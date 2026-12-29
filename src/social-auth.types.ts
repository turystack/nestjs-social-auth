import type { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

export type SocialAuthProvider = 'apple' | 'facebook' | 'google' | 'microsoft'

type BaseProfile = {
	/** Stable user identifier at the provider (`sub`, `oid`, or Graph `id`). */
	id: string
	/** May be absent: denied scope, phone-only account, or Apple private relay. */
	email: string | null
	/**
	 * Whether the provider vouches that the person owns `email`. Only a vouched
	 * address may be matched to an account that already holds it: an unvouched
	 * one is whatever the provider's user typed, and matching it hands that
	 * account to them.
	 */
	email_verified: boolean
}

/**
 * Per-provider profile shapes. Fields a provider can never return are typed
 * `null` (not `string | null`) so consumers don't build UX on data that will
 * never exist: Apple tokens carry no name/avatar, Microsoft tokens no avatar.
 */
export type SocialAuthProfileMap = {
	apple: BaseProfile & {
		provider: 'apple'
		/** Apple ID tokens never carry the name (it only comes in the first authorization response). */
		name: null
		avatar: null
	}
	facebook: BaseProfile & {
		provider: 'facebook'
		name: string | null
		avatar: string | null
	}
	google: BaseProfile & {
		provider: 'google'
		name: string | null
		avatar: string | null
	}
	microsoft: BaseProfile & {
		provider: 'microsoft'
		name: string | null
		/** Microsoft ID tokens never carry a photo (Graph requires a separate call). */
		avatar: null
	}
}

/** Discriminated union of all provider profiles — narrow via the `provider` field. */
export type SocialAuthProfile = SocialAuthProfileMap[SocialAuthProvider]

/** Profile type for a specific provider. */
export type SocialAuthProfileOf<P extends SocialAuthProvider> =
	SocialAuthProfileMap[P]

/** What the caller also demands of the token, beyond being genuine and the product's. */
export type SocialAuthResolveOptions = {
	/**
	 * The `nonce` this sign-in was started with at the provider. The token is
	 * refused when its claim is missing or different, so one obtained by
	 * another sign-in cannot be replayed. Left out, the claim is not looked at.
	 */
	nonce?: string
	/**
	 * The error thrown in place of `SocialAuthUnauthorizedException` when the
	 * token is refused, whatever the reason. For a route where the person is
	 * already signed in — linking an identity to the open account —: a 401
	 * there reads as a session that ended. Any other failure passes untouched.
	 */
	refusal?: (error: SocialAuthUnauthorizedException) => Error
}

/**
 * Only the Google and Apple adapters check a `nonce`. For any other provider,
 * or a provider that may be another, one does not compile: a `nonce` silently
 * ignored would pass for a checked one.
 */
export type SocialAuthResolveOptionsOf<P extends SocialAuthProvider> = [
	P,
] extends [
	'apple' | 'google',
]
	? SocialAuthResolveOptions
	: Omit<SocialAuthResolveOptions, 'nonce'> & {
			nonce?: never
		}

/**
 * Every client id the product holds at the provider: the site's and each
 * app's. An ID token is accepted when its audience is one of them, and no
 * other. An empty id is ignored, so an app not configured yet admits nothing;
 * with none left the provider refuses every token.
 */
export type SocialAuthClientIds = readonly string[]

export type SocialAuthModuleOptions = {
	apple?: {
		clientIds: SocialAuthClientIds
	}
	facebook?: {
		appId: string
		appSecret: string
	}
	google?: {
		clientIds: SocialAuthClientIds
	}
	microsoft?: {
		clientIds: SocialAuthClientIds
		/**
		 * `common` (default), `organizations`, `consumers` or a tenant GUID,
		 * which admits only that tenant. Anything else throws at boot.
		 */
		tenantId?: string
	}
}
