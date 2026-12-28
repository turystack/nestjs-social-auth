import { describe, expect, it, vi } from 'vitest'

import { MicrosoftAdapter } from './microsoft.adapter.js'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

vi.mock('jose', () => ({
	createRemoteJWKSet: vi.fn(() => 'mock-jwks'),
	jwtVerify: vi.fn(),
}))

import { jwtVerify } from 'jose'

const mockedJwtVerify = vi.mocked(jwtVerify)

const TENANT = '11111111-2222-3333-4444-555555555555'
const CONSUMER_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad'

const verified = (payload: Record<string, unknown>, tenant = TENANT) =>
	({
		payload: {
			aud: 'microsoft-client-id',
			iss: `https://login.microsoftonline.com/${tenant}/v2.0`,
			oid: 'ms-oid-default',
			tid: tenant,
			...payload,
		},
		protectedHeader: {
			alg: 'RS256',
		},
	}) as unknown as Awaited<ReturnType<typeof jwtVerify>>

describe('MicrosoftAdapter', () => {
	const adapter = new MicrosoftAdapter([
		'microsoft-client-id',
	])

	it('should return a normalized profile using oid claim', async () => {
		mockedJwtVerify.mockResolvedValueOnce(
			verified({
				email: 'user@outlook.com',
				name: 'John Microsoft',
				oid: 'ms-oid-123',
				preferred_username: 'john@company.com',
				sub: 'ms-sub-456',
			}),
		)

		const profile = await adapter.resolveIdentity('valid-token')

		expect(profile).toEqual({
			avatar: null,
			email: 'user@outlook.com',
			email_verified: false,
			id: 'ms-oid-123',
			name: 'John Microsoft',
			provider: 'microsoft',
		})
	})

	it('should verify an RS256 token against its own client id', async () => {
		mockedJwtVerify.mockResolvedValueOnce(verified({}))

		await adapter.resolveIdentity('valid-token')

		expect(mockedJwtVerify).toHaveBeenLastCalledWith(
			'valid-token',
			'mock-jwks',
			{
				algorithms: [
					'RS256',
				],
				audience: [
					'microsoft-client-id',
				],
			},
		)
	})

	it('should refuse every token when the client id is empty', async () => {
		mockedJwtVerify.mockClear()
		const unconfigured = new MicrosoftAdapter([
			'',
		])

		await expect(unconfigured.resolveIdentity('any-token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
		expect(mockedJwtVerify).not.toHaveBeenCalled()
	})

	it('should refuse a token whose issuer is not the tenant it names', async () => {
		mockedJwtVerify.mockResolvedValueOnce(
			verified({
				iss: 'https://login.microsoftonline.com/another-tenant/v2.0',
			}),
		)

		await expect(adapter.resolveIdentity('token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})

	it('should refuse a token without a tenant', async () => {
		mockedJwtVerify.mockResolvedValueOnce(
			verified({
				tid: undefined,
			}),
		)

		await expect(adapter.resolveIdentity('token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})

	it.each([
		[
			'a scope (an access token)',
			{
				scp: 'access_as_user',
			},
		],
		[
			'another authorized party',
			{
				azp: 'another-client-id',
			},
		],
		[
			'no oid',
			{
				oid: undefined,
				sub: 'ms-sub-pairwise',
			},
		],
	])('should refuse a token with %s', async (_, claims) => {
		mockedJwtVerify.mockResolvedValueOnce(verified(claims))

		await expect(adapter.resolveIdentity('token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})

	it('should accept a token whose authorized party is itself', async () => {
		mockedJwtVerify.mockResolvedValueOnce(
			verified({
				azp: 'microsoft-client-id',
			}),
		)

		const profile = await adapter.resolveIdentity('token')

		expect(profile.id).toBe('ms-oid-default')
	})

	it.each([
		[
			'99999999-8888-7777-6666-555555555555',
			TENANT,
			false,
		],
		[
			TENANT,
			TENANT,
			true,
		],
		[
			TENANT.toUpperCase(),
			TENANT,
			true,
		],
		[
			'organizations',
			TENANT,
			true,
		],
		[
			'organizations',
			CONSUMER_TENANT,
			false,
		],
		[
			'consumers',
			CONSUMER_TENANT,
			true,
		],
		[
			'consumers',
			TENANT,
			false,
		],
		[
			'common',
			CONSUMER_TENANT,
			true,
		],
	])(
		'should, under tenantId %s, admit a token from %s: %s',
		async (tenantId, tenant, admitted) => {
			const scoped = new MicrosoftAdapter(
				[
					'microsoft-client-id',
				],
				tenantId,
			)
			mockedJwtVerify.mockResolvedValueOnce(verified({}, tenant))

			const resolving = scoped.resolveIdentity('token')

			if (admitted) {
				await expect(resolving).resolves.toMatchObject({
					id: 'ms-oid-default',
				})
			} else {
				await expect(resolving).rejects.toThrow(SocialAuthUnauthorizedException)
			}
		},
	)

	it('should refuse at construction a tenantId it cannot compare', () => {
		expect(
			() =>
				new MicrosoftAdapter(
					[
						'microsoft-client-id',
					],
					'contoso.onmicrosoft.com',
				),
		).toThrow('tenantId must be a tenant GUID')
	})

	it('should fallback to email when preferred_username is missing', async () => {
		mockedJwtVerify.mockResolvedValueOnce(
			verified({
				email: 'fallback@outlook.com',
			}),
		)

		const profile = await adapter.resolveIdentity('token')

		expect(profile.email).toBe('fallback@outlook.com')
	})

	it('should fall back to preferred_username only when it looks like an email', async () => {
		mockedJwtVerify.mockResolvedValueOnce(
			verified({
				preferred_username: 'jane@company.com',
			}),
		)

		const profile = await adapter.resolveIdentity('token')

		expect(profile.email).toBe('jane@company.com')
	})

	it('should ignore preferred_username when it is not an email (phone or UPN)', async () => {
		mockedJwtVerify.mockResolvedValueOnce(
			verified({
				preferred_username: '+15551234567',
			}),
		)

		const profile = await adapter.resolveIdentity('token')

		expect(profile.email).toBeNull()
	})

	it('should return a null email when no email claims are present', async () => {
		mockedJwtVerify.mockResolvedValueOnce(verified({}))

		const profile = await adapter.resolveIdentity('token')

		expect(profile.email).toBeNull()
		expect(profile.name).toBeNull()
	})

	it('should default to the common tenant', async () => {
		const { createRemoteJWKSet } = await import('jose')
		new MicrosoftAdapter([
			'microsoft-client-id',
		])

		expect(vi.mocked(createRemoteJWKSet)).toHaveBeenCalledWith(
			new URL('https://login.microsoftonline.com/common/discovery/v2.0/keys'),
		)
	})

	it('should throw SocialAuthUnauthorizedException for invalid token', async () => {
		mockedJwtVerify.mockRejectedValueOnce(new Error('invalid token'))

		await expect(adapter.resolveIdentity('invalid-token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})
})
