import { describe, expect, it, vi } from 'vitest'

import { AppleAdapter } from './apple.adapter.js'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

vi.mock('jose', () => ({
	createRemoteJWKSet: vi.fn(() => 'mock-jwks'),
	jwtVerify: vi.fn(),
}))

import { jwtVerify } from 'jose'

const mockedJwtVerify = vi.mocked(jwtVerify)

describe('AppleAdapter', () => {
	const adapter = new AppleAdapter([
		'com.example.app',
	])

	it('should return a normalized profile for a valid token', async () => {
		mockedJwtVerify.mockResolvedValueOnce({
			payload: {
				email: 'user@privaterelay.appleid.com',
				sub: 'apple-user-123',
			},
			protectedHeader: {
				alg: 'ES256',
			},
		} as unknown as Awaited<ReturnType<typeof jwtVerify>>)

		const profile = await adapter.resolveIdentity('valid-token')

		expect(profile).toEqual({
			avatar: null,
			email: 'user@privaterelay.appleid.com',
			email_verified: false,
			id: 'apple-user-123',
			name: null,
			provider: 'apple',
		})
	})

	it.each([
		[
			true,
			true,
		],
		[
			'true',
			true,
		],
		[
			'false',
			false,
		],
	])(
		'should vouch for the email on email_verified %s',
		async (claim, vouched) => {
			mockedJwtVerify.mockResolvedValueOnce({
				payload: {
					email: 'user@privaterelay.appleid.com',
					email_verified: claim,
					sub: 'apple-user-789',
				},
				protectedHeader: {
					alg: 'ES256',
				},
			} as unknown as Awaited<ReturnType<typeof jwtVerify>>)

			const profile = await adapter.resolveIdentity('valid-token')

			expect(profile.email_verified).toBe(vouched)
		},
	)

	it('should return null email when not present', async () => {
		mockedJwtVerify.mockResolvedValueOnce({
			payload: {
				sub: 'apple-user-456',
			},
			protectedHeader: {
				alg: 'ES256',
			},
		} as unknown as Awaited<ReturnType<typeof jwtVerify>>)

		const profile = await adapter.resolveIdentity('subsequent-login')

		expect(profile).toEqual({
			avatar: null,
			email: null,
			email_verified: false,
			id: 'apple-user-456',
			name: null,
			provider: 'apple',
		})
	})

	it('should verify an RS256 token against its own client id and issuer', async () => {
		mockedJwtVerify.mockResolvedValueOnce({
			payload: {
				sub: 'pinned-user',
			},
			protectedHeader: {
				alg: 'RS256',
			},
		} as unknown as Awaited<ReturnType<typeof jwtVerify>>)

		await adapter.resolveIdentity('valid-token')

		expect(mockedJwtVerify).toHaveBeenLastCalledWith(
			'valid-token',
			'mock-jwks',
			{
				algorithms: [
					'RS256',
				],
				audience: [
					'com.example.app',
				],
				issuer: 'https://appleid.apple.com',
			},
		)
	})

	it('should refuse every token when the client id is empty', async () => {
		mockedJwtVerify.mockClear()
		const unconfigured = new AppleAdapter([
			'',
		])

		await expect(unconfigured.resolveIdentity('any-token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
		expect(mockedJwtVerify).not.toHaveBeenCalled()
	})

	it('should throw SocialAuthUnauthorizedException for invalid token', async () => {
		mockedJwtVerify.mockRejectedValueOnce(new Error('invalid token'))

		await expect(adapter.resolveIdentity('invalid-token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})
})
