import { createHmac } from 'node:crypto'

import type { SocialAuthAdapter } from '@/social-auth.adapter.interface.js'
import type { SocialAuthProfileOf } from '@/social-auth.types.js'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

const GRAPH_API_URL = 'https://graph.facebook.com/v25.0'
const GRAPH_API_FIELDS = 'id,name,email,picture.type(large)'

export class FacebookAdapter implements SocialAuthAdapter<'facebook'> {
	constructor(
		private readonly appId: string,
		private readonly appSecret: string,
	) {}

	async resolveIdentity(
		token: string,
	): Promise<SocialAuthProfileOf<'facebook'>> {
		// The Graph API answers `/me` for a token of any app: without the app
		// credentials there is no way to tell a token issued to this one.
		if (!this.appId || !this.appSecret) {
			throw new SocialAuthUnauthorizedException(
				'Provider "facebook" is not configured: its app id or secret is empty.',
			)
		}

		try {
			const userId = await this._issuedUserId(token)
			const proof = createHmac('sha256', this.appSecret)
				.update(token)
				.digest('hex')
			const url = `${GRAPH_API_URL}/me?fields=${GRAPH_API_FIELDS}&access_token=${encodeURIComponent(token)}&appsecret_proof=${proof}`
			const response = await fetch(url)

			if (!response.ok) {
				throw new SocialAuthUnauthorizedException()
			}

			const data = (await response.json()) as {
				id?: string
				name?: string
				email?: string
				picture?: {
					data?: {
						url?: string
					}
				}
			}

			if (!data.id || data.id !== userId) {
				throw new SocialAuthUnauthorizedException()
			}

			return {
				avatar: data.picture?.data?.url ?? null,
				email: data.email ?? null,
				// The Graph API answers an address with no word on whether it
				// was confirmed, so it is never vouched for.
				email_verified: false,
				id: data.id,
				name: data.name ?? null,
				provider: 'facebook',
			}
		} catch (error) {
			if (error instanceof SocialAuthUnauthorizedException) {
				throw error
			}
			throw new SocialAuthUnauthorizedException()
		}
	}

	/**
	 * The person a valid token was issued to, by `debug_token` under the app's
	 * own access token — refused unless the token belongs to this app.
	 */
	private async _issuedUserId(token: string): Promise<string> {
		const appAccessToken = `${this.appId}|${this.appSecret}`
		const url = `${GRAPH_API_URL}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(appAccessToken)}`
		const response = await fetch(url)

		if (!response.ok) {
			throw new SocialAuthUnauthorizedException()
		}

		const { data } = (await response.json()) as {
			data?: {
				app_id?: string
				is_valid?: boolean
				type?: string
				user_id?: string
			}
		}

		// Only a person's token: a page or system-user token of this same app
		// is not someone signing in.
		if (
			!data?.is_valid ||
			data.app_id !== this.appId ||
			data.type !== 'USER' ||
			!data.user_id
		) {
			throw new SocialAuthUnauthorizedException()
		}

		return data.user_id
	}
}
