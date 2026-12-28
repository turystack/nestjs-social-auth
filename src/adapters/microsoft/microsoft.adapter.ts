import { createRemoteJWKSet, jwtVerify } from 'jose'

import type { SocialAuthAdapter } from '@/social-auth.adapter.interface.js'
import type {
	SocialAuthClientIds,
	SocialAuthProfileOf,
} from '@/social-auth.types.js'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

const TENANT_GUID =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu

/** The tenant every personal Microsoft account signs in from. */
const CONSUMER_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad'

/** Which `tid` each `tenantId` admits. */
function tenantPolicy(tenantId: string): (tenant: string) => boolean {
	switch (tenantId) {
		case 'common':
			return () => true
		case 'organizations':
			return (tenant) => tenant !== CONSUMER_TENANT
		case 'consumers':
			return (tenant) => tenant === CONSUMER_TENANT
		default:
			if (!TENANT_GUID.test(tenantId)) {
				// A domain name cannot be compared to the `tid` a token carries,
				// and skipping the comparison would admit every tenant.
				throw new Error(
					`[MicrosoftAdapter] tenantId must be a tenant GUID, "common", "organizations" or "consumers"; got "${tenantId}"`,
				)
			}

			return (tenant) => tenant.toLowerCase() === tenantId.toLowerCase()
	}
}

export class MicrosoftAdapter implements SocialAuthAdapter<'microsoft'> {
	private readonly jwks: ReturnType<typeof createRemoteJWKSet>
	private readonly clientIds: string[]
	private readonly admits: (tenant: string) => boolean

	constructor(clientIds: SocialAuthClientIds, tenantId = 'common') {
		this.clientIds = clientIds.filter((clientId) => clientId !== '')
		this.admits = tenantPolicy(tenantId)
		const jwksUri = `https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`
		this.jwks = createRemoteJWKSet(new URL(jwksUri))
	}

	async resolveIdentity(
		token: string,
	): Promise<SocialAuthProfileOf<'microsoft'>> {
		// Every Entra app signs with the same keys, and the `oid` is the same
		// in all of them: without the audience, a token issued to any other
		// app would sign its holder in.
		if (this.clientIds.length === 0) {
			throw new SocialAuthUnauthorizedException(
				'Provider "microsoft" is not configured: it has no client id.',
			)
		}

		try {
			const { payload } = await jwtVerify(token, this.jwks, {
				algorithms: [
					'RS256',
				],
				audience: this.clientIds,
			})

			// `common`, `organizations` and `consumers` sign for every tenant,
			// so the issuer is checked against the tenant the token names.
			const tenant = payload.tid as string | undefined

			if (
				!tenant ||
				payload.iss !== `https://login.microsoftonline.com/${tenant}/v2.0` ||
				!this.admits(tenant)
			) {
				throw new SocialAuthUnauthorizedException()
			}

			// An access token for this app's own API carries the same audience
			// and issuer; it names a scope and the client it was issued to —
			// possibly another of the product's, so the list is no answer here.
			if (
				payload.scp !== undefined ||
				(payload.azp !== undefined && payload.azp !== payload.aud)
			) {
				throw new SocialAuthUnauthorizedException()
			}

			// `sub` is pairwise per app: falling back to it would turn the same
			// person into a second account when a client drops `profile`.
			const id = payload.oid as string | undefined

			if (!id) {
				throw new SocialAuthUnauthorizedException()
			}

			// `preferred_username` is a UPN — often an email, but it can be a
			// phone number or an arbitrary username, so it is only a fallback
			// and only when it looks like an email.
			const preferredUsername = payload.preferred_username as string | undefined
			let email: string | null = (payload.email as string) ?? null

			if (email === null && preferredUsername) {
				const isPreferredUsernameEmail = preferredUsername.includes('@')

				if (isPreferredUsernameEmail) {
					email = preferredUsername
				}
			}

			return {
				avatar: null,
				email,
				// Entra lets a tenant write any address into `email` without
				// proving it, so the claim is never vouched for.
				email_verified: false,
				id,
				name: (payload.name as string) ?? null,
				provider: 'microsoft',
			}
		} catch {
			throw new SocialAuthUnauthorizedException()
		}
	}
}
