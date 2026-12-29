import { Inject, Injectable } from '@nestjs/common'

import type { SocialAuthAdapter } from '@/social-auth.adapter.interface.js'
import { SOCIAL_AUTH_ADAPTERS } from '@/social-auth.constants.js'
import type {
	SocialAuthProfileOf,
	SocialAuthProvider,
	SocialAuthResolveOptionsOf,
} from '@/social-auth.types.js'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

type AdapterRegistry = ReadonlyMap<SocialAuthProvider, SocialAuthAdapter>

@Injectable()
export class SocialAuthService {
	constructor(
		@Inject(SOCIAL_AUTH_ADAPTERS)
		private readonly adapters: AdapterRegistry,
	) {}

	/**
	 * Resolves the user identity for the given provider token. The return
	 * type narrows per provider — e.g. `'apple'` yields `name: null`. With
	 * `options.nonce`, a token whose claim is missing or different is refused;
	 * `options.refusal` picks the error of a refused token.
	 */
	async resolveIdentity<P extends SocialAuthProvider>(
		provider: P,
		token: string,
		options?: SocialAuthResolveOptionsOf<P>,
	): Promise<SocialAuthProfileOf<P>> {
		const { refusal, ...demands } = options ?? {}

		try {
			return await this.resolve(
				provider,
				token,
				demands.nonce === undefined
					? undefined
					: (demands as SocialAuthResolveOptionsOf<P>),
			)
		} catch (error) {
			const isRefused =
				refusal !== undefined &&
				error instanceof SocialAuthUnauthorizedException

			if (isRefused) {
				throw refusal(error)
			}

			throw error
		}
	}

	private async resolve<P extends SocialAuthProvider>(
		provider: P,
		token: string,
		options?: SocialAuthResolveOptionsOf<P>,
	): Promise<SocialAuthProfileOf<P>> {
		const adapter = this.adapters.get(provider) as
			| SocialAuthAdapter<P>
			| undefined

		if (!adapter) {
			throw new SocialAuthUnauthorizedException(
				`Provider "${provider}" is not configured.`,
			)
		}

		return adapter.resolveIdentity(token, options)
	}
}
