import { createRemoteJWKSet, jwtVerify } from 'jose'

import type { SocialAuthAdapter } from '@/social-auth.adapter.interface.js'
import type {
	SocialAuthClientIds,
	SocialAuthProfileOf,
	SocialAuthResolveOptions,
} from '@/social-auth.types.js'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

const APPLE_JWKS_URI = 'https://appleid.apple.com/auth/keys'
const APPLE_ISSUER = 'https://appleid.apple.com'

export class AppleAdapter implements SocialAuthAdapter<'apple'> {
	private readonly jwks = createRemoteJWKSet(new URL(APPLE_JWKS_URI))

	private readonly clientIds: string[]

	constructor(clientIds: SocialAuthClientIds) {
		this.clientIds = clientIds.filter((clientId) => clientId !== '')
	}

	async resolveIdentity(
		token: string,
		options?: SocialAuthResolveOptions,
	): Promise<SocialAuthProfileOf<'apple'>> {
		// Said apart from a refused token: nothing could ever be accepted.
		if (this.clientIds.length === 0) {
			throw new SocialAuthUnauthorizedException(
				'Provider "apple" is not configured: it has no client id.',
			)
		}

		try {
			const { payload } = await jwtVerify(token, this.jwks, {
				algorithms: [
					'RS256',
				],
				audience: this.clientIds,
				issuer: APPLE_ISSUER,
			})

			if (options?.nonce !== undefined && payload.nonce !== options.nonce) {
				throw new SocialAuthUnauthorizedException()
			}

			return {
				avatar: null,
				email: (payload.email as string) ?? null,
				// Apple writes the claim as a boolean or as the string "true".
				email_verified:
					typeof payload.email === 'string' &&
					(payload.email_verified === true ||
						payload.email_verified === 'true'),
				id: payload.sub!,
				name: null,
				provider: 'apple',
			}
		} catch {
			throw new SocialAuthUnauthorizedException()
		}
	}
}
