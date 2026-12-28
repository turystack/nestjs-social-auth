import type {
	SocialAuthProfileOf,
	SocialAuthProvider,
	SocialAuthResolveOptionsOf,
} from '@/social-auth.types.js'

export interface SocialAuthAdapter<
	P extends SocialAuthProvider = SocialAuthProvider,
> {
	resolveIdentity(
		token: string,
		options?: SocialAuthResolveOptionsOf<P>,
	): Promise<SocialAuthProfileOf<P>>
}
