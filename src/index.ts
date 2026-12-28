export type { SocialAuthAdapter } from '@/social-auth.adapter.interface.js'
export * from '@/social-auth.module.js'
export * from '@/social-auth.service.js'
export type {
	SocialAuthClientIds,
	SocialAuthModuleOptions,
	SocialAuthProfile,
	SocialAuthProfileMap,
	SocialAuthProfileOf,
	SocialAuthProvider,
	SocialAuthResolveOptions,
	SocialAuthResolveOptionsOf,
} from '@/social-auth.types.js'

export { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'
