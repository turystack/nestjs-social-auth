import { createHmac } from 'node:crypto'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { FacebookAdapter } from './facebook.adapter.js'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

const APP_ID = 'facebook-app-id'
const APP_SECRET = 'facebook-app-secret'

const answer = (body: unknown, ok = true) =>
	({
		json: async () => body,
		ok,
		status: ok ? 200 : 400,
	}) as Response

const issued = (data: Record<string, unknown> = {}) =>
	answer({
		data: {
			app_id: APP_ID,
			is_valid: true,
			type: 'USER',
			user_id: 'fb-user-123',
			...data,
		},
	})

describe('FacebookAdapter', () => {
	const adapter = new FacebookAdapter(APP_ID, APP_SECRET)

	afterEach(() => {
		vi.restoreAllMocks()
	})

	it('should return a normalized profile for a token issued to the app', async () => {
		vi.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(issued())
			.mockResolvedValueOnce(
				answer({
					email: 'user@facebook.com',
					id: 'fb-user-123',
					name: 'Jane Doe',
					picture: {
						data: {
							url: 'https://graph.facebook.com/photo.jpg',
						},
					},
				}),
			)

		const profile = await adapter.resolveIdentity('valid-access-token')

		expect(profile).toEqual({
			avatar: 'https://graph.facebook.com/photo.jpg',
			email: 'user@facebook.com',
			email_verified: false,
			id: 'fb-user-123',
			name: 'Jane Doe',
			provider: 'facebook',
		})
	})

	it('should inspect the token under the app access token, then sign /me with the app secret', async () => {
		const fetchSpy = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(issued())
			.mockResolvedValueOnce(
				answer({
					id: 'fb-user-123',
				}),
			)

		await adapter.resolveIdentity('valid-access-token')

		const [inspect, me] = fetchSpy.mock.calls.map(
			([url]) => new URL(String(url)),
		)
		const proof = createHmac('sha256', APP_SECRET)
			.update('valid-access-token')
			.digest('hex')

		expect(inspect?.pathname).toBe('/v25.0/debug_token')
		expect(inspect?.searchParams.get('input_token')).toBe('valid-access-token')
		expect(inspect?.searchParams.get('access_token')).toBe(
			`${APP_ID}|${APP_SECRET}`,
		)
		expect(me?.pathname).toBe('/v25.0/me')
		expect(me?.searchParams.get('appsecret_proof')).toBe(proof)
	})

	it('should return null for missing optional fields', async () => {
		vi.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(issued())
			.mockResolvedValueOnce(
				answer({
					id: 'fb-user-123',
				}),
			)

		const profile = await adapter.resolveIdentity('minimal-token')

		expect(profile).toEqual({
			avatar: null,
			email: null,
			email_verified: false,
			id: 'fb-user-123',
			name: null,
			provider: 'facebook',
		})
	})

	it.each([
		[
			'issued to another app',
			{
				app_id: 'another-app',
			},
		],
		[
			'no longer valid',
			{
				is_valid: false,
			},
		],
		[
			'that is not a person',
			{
				type: 'PAGE',
			},
		],
		[
			'naming no person',
			{
				user_id: undefined,
			},
		],
	])('should refuse a token %s', async (_, data) => {
		const fetchSpy = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(issued(data))

		await expect(adapter.resolveIdentity('token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
		expect(fetchSpy).toHaveBeenCalledTimes(1)
	})

	it.each([
		[
			'',
			APP_SECRET,
		],
		[
			APP_ID,
			'',
		],
	])(
		'should refuse every token when the app id %j or secret is empty',
		async (appId, appSecret) => {
			const fetchSpy = vi.spyOn(globalThis, 'fetch')
			const unconfigured = new FacebookAdapter(appId, appSecret)

			await expect(unconfigured.resolveIdentity('any-token')).rejects.toThrow(
				SocialAuthUnauthorizedException,
			)
			expect(fetchSpy).not.toHaveBeenCalled()
		},
	)

	it('should refuse when /me answers another person than the token was issued to', async () => {
		vi.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(issued())
			.mockResolvedValueOnce(
				answer({
					id: 'fb-user-999',
				}),
			)

		await expect(adapter.resolveIdentity('token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})

	it('should throw when the inspection is not ok', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(answer({}, false))

		await expect(adapter.resolveIdentity('bad-token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})

	it('should throw when /me is not ok', async () => {
		vi.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce(issued())
			.mockResolvedValueOnce(answer({}, false))

		await expect(adapter.resolveIdentity('bad-token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})

	it('should throw when fetch fails', async () => {
		vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
			new Error('Network error'),
		)

		await expect(adapter.resolveIdentity('token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})
})
