import { UnauthorizedError } from '@turystack/exceptions'

/**
 * 401 from `SocialAuthService` and the provider adapters: an ID token that is
 * missing, forged, expired or for another audience, or a provider that is not
 * configured. An `UnauthorizedError` with the stable code
 * `social_auth.unauthorized`, serialized by `AppErrorTransform` as
 * `{ status_code: 401, code: 'social_auth.unauthorized', message }`.
 */
export class SocialAuthUnauthorizedException extends UnauthorizedError {
	static readonly code = 'social_auth.unauthorized'

	override readonly name = 'SocialAuthUnauthorizedException'

	constructor(message = 'Social authentication failed.') {
		super(message, undefined, SocialAuthUnauthorizedException.code)
	}
}
