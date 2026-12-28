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
	 * `options.nonce`, a token whose claim is missing or different is refused.
	 */
	async resolveIdentity<P extends SocialAuthProvider>(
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
