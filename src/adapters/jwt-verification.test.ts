import {
	createLocalJWKSet,
	exportJWK,
	generateKeyPair,
	type JWTPayload,
	type KeyLike,
	SignJWT,
} from 'jose'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { AppleAdapter } from '@/adapters/apple/index.js'
import { GoogleAdapter } from '@/adapters/google/index.js'
import { MicrosoftAdapter } from '@/adapters/microsoft/index.js'
import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

type KeySet = ReturnType<typeof createLocalJWKSet>

// Real jose end to end; only the provider's remote key set is swapped for a
// local one, so audience, issuer, algorithm and signature are all checked.
const provider = vi.hoisted(() => ({
	keys: undefined as KeySet | undefined,
}))

vi.mock('jose', async (importOriginal) => {
	const actual = await importOriginal<typeof import('jose')>()

	return {
		...actual,
		createRemoteJWKSet: () =>
			((...args: Parameters<KeySet>) => provider.keys!(...args)) as KeySet,
	}
})

const TENANT = '11111111-2222-3333-4444-555555555555'
const MICROSOFT_ISSUER = `https://login.microsoftonline.com/${TENANT}/v2.0`

let providerKey: KeyLike
let foreignKey: KeyLike

const signed = (
	claims: JWTPayload,
	{
		audience,
		issuer,
		key = providerKey,
	}: {
		audience: string
		issuer: string
		key?: KeyLike
	},
) =>
	new SignJWT(claims)
		.setProtectedHeader({
			alg: 'RS256',
			kid: 'provider',
		})
		.setAudience(audience)
		.setIssuer(issuer)
		.setSubject('person-1')
		.setIssuedAt()
		.setExpirationTime('5m')
		.sign(key)

const unsigned = (claims: JWTPayload) => {
	const encode = (value: object) =>
		Buffer.from(JSON.stringify(value)).toString('base64url')

	return `${encode({
		alg: 'none',
	})}.${encode({
		exp: Math.floor(Date.now() / 1000) + 300,
		sub: 'person-1',
		...claims,
	})}.`
}

const symmetric = (claims: JWTPayload, audience: string, issuer: string) =>
	new SignJWT(claims)
		.setProtectedHeader({
			alg: 'HS256',
			kid: 'provider',
		})
		.setAudience(audience)
		.setIssuer(issuer)
		.setSubject('person-1')
		.setExpirationTime('5m')
		.sign(new TextEncoder().encode('a-secret-anyone-could-pick-32-bytes!'))

beforeAll(async () => {
	const pair = await generateKeyPair('RS256')
	providerKey = pair.privateKey
	foreignKey = (await generateKeyPair('RS256')).privateKey

	provider.keys = createLocalJWKSet({
		keys: [
			{
				...(await exportJWK(pair.publicKey)),
				alg: 'RS256',
				kid: 'provider',
			},
		],
	})
})

const ADAPTERS = [
	{
		adapter: (
			clientIds: string[] = [
				'google-client',
			],
		) => new GoogleAdapter(clientIds),
		audience: 'google-client',
		claims: {},
		issuer: 'https://accounts.google.com',
		name: 'Google',
	},
	{
		adapter: (
			clientIds: string[] = [
				'com.acme.web',
			],
		) => new AppleAdapter(clientIds),
		audience: 'com.acme.web',
		claims: {},
		issuer: 'https://appleid.apple.com',
		name: 'Apple',
	},
	{
		adapter: (
			clientIds: string[] = [
				'microsoft-client',
			],
		) => new MicrosoftAdapter(clientIds),
		audience: 'microsoft-client',
		claims: {
			oid: 'oid-1',
			tid: TENANT,
		},
		issuer: MICROSOFT_ISSUER,
		name: 'Microsoft',
	},
]

describe.each(ADAPTERS)(
	'$name adapter with real verification',
	({ adapter, audience, claims, issuer }) => {
		it('should accept a token the provider signed for this app', async () => {
			const token = await signed(claims, {
				audience,
				issuer,
			})

			await expect(adapter().resolveIdentity(token)).resolves.toMatchObject({
				id: expect.any(String),
			})
		})

		it('should refuse a token the provider signed for another app', async () => {
			const token = await signed(claims, {
				audience: 'another-app',
				issuer,
			})

			await expect(adapter().resolveIdentity(token)).rejects.toThrow(
				SocialAuthUnauthorizedException,
			)
		})

		it('should accept a token for any of several client ids, and refuse one for none of them', async () => {
			const several = adapter([
				'web-client',
				'ios-client',
				'',
				'android-client',
			])

			for (const accepted of [
				'web-client',
				'ios-client',
				'android-client',
			]) {
				await expect(
					several.resolveIdentity(
						await signed(claims, {
							audience: accepted,
							issuer,
						}),
					),
					accepted,
				).resolves.toMatchObject({
					id: expect.any(String),
				})
			}

			for (const refused of [
				'another-app',
				'web-client-2',
				'',
			]) {
				await expect(
					several.resolveIdentity(
						await signed(claims, {
							audience: refused,
							issuer,
						}),
					),
					refused,
				).rejects.toThrow(SocialAuthUnauthorizedException)
			}
		})

		it('should refuse every token when no client id is left', async () => {
			for (const clientIds of [
				[],
				[
					'',
				],
			]) {
				await expect(
					adapter(clientIds).resolveIdentity(
						await signed(claims, {
							audience,
							issuer,
						}),
					),
				).rejects.toThrow('has no client id')
			}
		})

		it('should refuse a token signed by a key the provider does not hold', async () => {
			const token = await signed(claims, {
				audience,
				issuer,
				key: foreignKey,
			})

			await expect(adapter().resolveIdentity(token)).rejects.toThrow(
				SocialAuthUnauthorizedException,
			)
		})

		it('should refuse an unsigned token', async () => {
			const token = unsigned({
				...claims,
				aud: audience,
				iss: issuer,
			})

			await expect(adapter().resolveIdentity(token)).rejects.toThrow(
				SocialAuthUnauthorizedException,
			)
		})

		it('should refuse a token signed with a shared secret', async () => {
			const token = await symmetric(claims, audience, issuer)

			await expect(adapter().resolveIdentity(token)).rejects.toThrow(
				SocialAuthUnauthorizedException,
			)
		})
	},
)

describe.each([
	{
		adapter: new GoogleAdapter([
			'google-client',
		]),
		audience: 'google-client',
		issuer: 'https://accounts.google.com',
		name: 'Google',
	},
	{
		adapter: new AppleAdapter([
			'com.acme.web',
		]),
		audience: 'com.acme.web',
		issuer: 'https://appleid.apple.com',
		name: 'Apple',
	},
])('$name nonce with real verification', ({ adapter, audience, issuer }) => {
	const tokenWith = (claims: JWTPayload) =>
		signed(claims, {
			audience,
			issuer,
		})

	it('should accept a token carrying the nonce asked for', async () => {
		const token = await tokenWith({
			nonce: 'nonce-1',
		})

		await expect(
			adapter.resolveIdentity(token, {
				nonce: 'nonce-1',
			}),
		).resolves.toMatchObject({
			id: 'person-1',
		})
	})

	it('should refuse a token carrying another nonce', async () => {
		const token = await tokenWith({
			nonce: 'nonce-2',
		})

		await expect(
			adapter.resolveIdentity(token, {
				nonce: 'nonce-1',
			}),
		).rejects.toThrow(SocialAuthUnauthorizedException)
	})

	it.each([
		'nonce-1',
		'',
	])(
		'should refuse a token carrying no nonce when "%s" is asked for',
		async (nonce) => {
			const token = await tokenWith({})

			await expect(
				adapter.resolveIdentity(token, {
					nonce,
				}),
			).rejects.toThrow(SocialAuthUnauthorizedException)
		},
	)

	it('should not look at the nonce when none is asked for', async () => {
		const token = await tokenWith({
			nonce: 'nonce-2',
		})

		await expect(adapter.resolveIdentity(token)).resolves.toMatchObject({
			id: 'person-1',
		})
	})
})

describe('Google adapter with real verification', () => {
	it('should accept the issuer written without its scheme', async () => {
		const token = await signed(
			{},
			{
				audience: 'google-client',
				issuer: 'accounts.google.com',
			},
		)

		await expect(
			new GoogleAdapter([
				'google-client',
			]).resolveIdentity(token),
		).resolves.toMatchObject({
			id: 'person-1',
		})
	})

	it('should refuse a token for another app when its own client id is empty', async () => {
		const token = await signed(
			{},
			{
				audience: 'another-app',
				issuer: 'https://accounts.google.com',
			},
		)

		await expect(
			new GoogleAdapter([
				'',
			]).resolveIdentity(token),
		).rejects.toThrow(SocialAuthUnauthorizedException)
	})
})

describe('Microsoft adapter with real verification', () => {
	it('should refuse a token whose issuer is another tenant than it names', async () => {
		const token = await signed(
			{
				oid: 'oid-1',
				tid: TENANT,
			},
			{
				audience: 'microsoft-client',
				issuer:
					'https://login.microsoftonline.com/99999999-8888-7777-6666-555555555555/v2.0',
			},
		)

		await expect(
			new MicrosoftAdapter([
				'microsoft-client',
			]).resolveIdentity(token),
		).rejects.toThrow(SocialAuthUnauthorizedException)
	})

	it('should refuse an access token for its own API', async () => {
		const token = await signed(
			{
				azp: 'another-client',
				oid: 'oid-1',
				scp: 'access_as_user',
				tid: TENANT,
			},
			{
				audience: 'microsoft-client',
				issuer: MICROSOFT_ISSUER,
			},
		)

		await expect(
			new MicrosoftAdapter([
				'microsoft-client',
			]).resolveIdentity(token),
		).rejects.toThrow(SocialAuthUnauthorizedException)
	})

	it("should refuse a token issued to another of the product's clients for this one", async () => {
		const token = await signed(
			{
				azp: 'ios-client',
				oid: 'oid-1',
				tid: TENANT,
			},
			{
				audience: 'web-client',
				issuer: MICROSOFT_ISSUER,
			},
		)

		await expect(
			new MicrosoftAdapter([
				'web-client',
				'ios-client',
			]).resolveIdentity(token),
		).rejects.toThrow(SocialAuthUnauthorizedException)
	})
})
