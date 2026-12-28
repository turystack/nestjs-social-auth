import { describe, expect, it, vi } from 'vitest'

import { GoogleAdapter } from './google.adapter.js'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

vi.mock('jose', () => ({
	createRemoteJWKSet: vi.fn(() => 'mock-jwks'),
	jwtVerify: vi.fn(),
}))

import { jwtVerify } from 'jose'

const mockedJwtVerify = vi.mocked(jwtVerify)

describe('GoogleAdapter', () => {
	const adapter = new GoogleAdapter([
		'google-client-id',
	])

	it('should return a normalized profile for a valid token', async () => {
		mockedJwtVerify.mockResolvedValueOnce({
			payload: {
				email: 'user@gmail.com',
				name: 'John Doe',
				picture: 'https://lh3.googleusercontent.com/photo.jpg',
				sub: 'google-user-123',
			},
			protectedHeader: {
				alg: 'RS256',
			},
		} as unknown as Awaited<ReturnType<typeof jwtVerify>>)

		const profile = await adapter.resolveIdentity('valid-token')

		expect(profile).toEqual({
			avatar: 'https://lh3.googleusercontent.com/photo.jpg',
			email: 'user@gmail.com',
			email_verified: false,
			id: 'google-user-123',
			name: 'John Doe',
			provider: 'google',
		})
	})

	it('should return null for missing optional claims', async () => {
		mockedJwtVerify.mockResolvedValueOnce({
			payload: {
				sub: 'google-user-456',
			},
			protectedHeader: {
				alg: 'RS256',
			},
		} as unknown as Awaited<ReturnType<typeof jwtVerify>>)

		const profile = await adapter.resolveIdentity('minimal-token')

		expect(profile).toEqual({
			avatar: null,
			email: null,
			email_verified: false,
			id: 'google-user-456',
			name: null,
			provider: 'google',
		})
	})

	it.each([
		[
			true,
			true,
		],
		[
			false,
			false,
		],
		[
			'true',
			false,
		],
	])(
		'should vouch for the email only on email_verified %s',
		async (claim, vouched) => {
			mockedJwtVerify.mockResolvedValueOnce({
				payload: {
					email: 'user@gmail.com',
					email_verified: claim,
					sub: 'google-user-789',
				},
				protectedHeader: {
					alg: 'RS256',
				},
			} as unknown as Awaited<ReturnType<typeof jwtVerify>>)

			const profile = await adapter.resolveIdentity('valid-token')

			expect(profile.email_verified).toBe(vouched)
		},
	)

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
					'google-client-id',
				],
				issuer: [
					'https://accounts.google.com',
					'accounts.google.com',
				],
			},
		)
	})

	it('should refuse every token when the client id is empty', async () => {
		mockedJwtVerify.mockClear()
		const unconfigured = new GoogleAdapter([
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
