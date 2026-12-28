import { createRemoteJWKSet, jwtVerify } from 'jose'

import type { SocialAuthAdapter } from '@/social-auth.adapter.interface.js'
import type {
	SocialAuthClientIds,
	SocialAuthProfileOf,
	SocialAuthResolveOptions,
} from '@/social-auth.types.js'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

const GOOGLE_JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs'
// Google signs with either spelling of its issuer.
const GOOGLE_ISSUERS = [
	'https://accounts.google.com',
	'accounts.google.com',
]

export class GoogleAdapter implements SocialAuthAdapter<'google'> {
	private readonly jwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URI))

	private readonly clientIds: string[]

	constructor(clientIds: SocialAuthClientIds) {
		this.clientIds = clientIds.filter((clientId) => clientId !== '')
	}

	async resolveIdentity(
		token: string,
		options?: SocialAuthResolveOptions,
	): Promise<SocialAuthProfileOf<'google'>> {
		// Said apart from a refused token: nothing could ever be accepted.
		if (this.clientIds.length === 0) {
			throw new SocialAuthUnauthorizedException(
				'Provider "google" is not configured: it has no client id.',
			)
		}

		try {
			const { payload } = await jwtVerify(token, this.jwks, {
				algorithms: [
					'RS256',
				],
				audience: this.clientIds,
				issuer: GOOGLE_ISSUERS,
			})

			if (options?.nonce !== undefined && payload.nonce !== options.nonce) {
				throw new SocialAuthUnauthorizedException()
			}

			return {
				avatar: (payload.picture as string) ?? null,
				email: (payload.email as string) ?? null,
				email_verified:
					typeof payload.email === 'string' && payload.email_verified === true,
				id: payload.sub!,
				name: (payload.name as string) ?? null,
				provider: 'google',
			}
		} catch {
			throw new SocialAuthUnauthorizedException()
		}
	}
}
