import { Test } from '@nestjs/testing'
import { describe, expect, it, vi } from 'vitest'

import { SOCIAL_AUTH_ADAPTERS } from '@/social-auth.constants.js'
import { SocialAuthService } from '@/social-auth.service.js'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

describe('SocialAuthService', () => {
	const mockProfile = {
		avatar: 'https://example.com/avatar.jpg',
		email: 'user@example.com',
		id: '123',
		name: 'John Doe',
	}

	const mockAdapter = {
		resolveIdentity: vi.fn().mockResolvedValue(mockProfile),
	}

	async function createService(
		adapters: Map<string, typeof mockAdapter> = new Map([
			[
				'google',
				mockAdapter,
			],
		]),
	) {
		const module = await Test.createTestingModule({
			providers: [
				{
					provide: SOCIAL_AUTH_ADAPTERS,
					useValue: adapters,
				},
				SocialAuthService,
			],
		}).compile()

		return module.get(SocialAuthService)
	}

	it('should delegate to the correct adapter', async () => {
		const service = await createService()

		const result = await service.resolveIdentity('google', 'valid-token')

		expect(result).toEqual(mockProfile)
		expect(mockAdapter.resolveIdentity).toHaveBeenCalledWith(
			'valid-token',
			undefined,
		)
	})

	it('should hand the nonce to the adapter', async () => {
		const service = await createService()

		await service.resolveIdentity('google', 'valid-token', {
			nonce: 'nonce-1',
		})

		expect(mockAdapter.resolveIdentity).toHaveBeenLastCalledWith(
			'valid-token',
			{
				nonce: 'nonce-1',
			},
		)
	})

	it('should not compile a nonce for a provider that would ignore it', async () => {
		const service = await createService(new Map())

		await expect(
			service.resolveIdentity('facebook', 'token', {
				// @ts-expect-error only Google and Apple check a nonce.
				nonce: 'nonce-1',
			}),
		).rejects.toThrow(SocialAuthUnauthorizedException)
	})

	it('should throw when provider is not configured', async () => {
		const service = await createService(new Map())

		await expect(service.resolveIdentity('facebook', 'token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})

	it('should propagate adapter errors', async () => {
		const failingAdapter = {
			resolveIdentity: vi
				.fn()
				.mockRejectedValue(new SocialAuthUnauthorizedException()),
		}

		const service = await createService(
			new Map([
				[
					'apple',
					failingAdapter,
				],
			]),
		)

		await expect(service.resolveIdentity('apple', 'bad-token')).rejects.toThrow(
			SocialAuthUnauthorizedException,
		)
	})

	describe('with the error of a refused token chosen by the caller', () => {
		class LinkRefused extends Error {}

		const refusal = () => new LinkRefused('The identity could not be verified.')
		const failingWith = (error: Error) =>
			createService(
				new Map([
					[
						'apple',
						{
							resolveIdentity: vi.fn().mockRejectedValue(error),
						},
					],
				]),
			)

		it('should throw it for a refused token', async () => {
			const service = await failingWith(new SocialAuthUnauthorizedException())

			await expect(
				service.resolveIdentity('apple', 'bad-token', {
					refusal,
				}),
			).rejects.toThrow(LinkRefused)
		})

		it('should throw it for a provider that is not configured, which takes no nonce', async () => {
			const service = await createService(new Map())

			await expect(
				service.resolveIdentity('facebook', 'token', {
					refusal,
				}),
			).rejects.toThrow(LinkRefused)
		})

		it('should hand it the refusal it replaces', async () => {
			const refused = new SocialAuthUnauthorizedException('Expired.')
			const service = await failingWith(refused)
			const received = vi.fn(refusal)

			await expect(
				service.resolveIdentity('apple', 'bad-token', {
					refusal: received,
				}),
			).rejects.toThrow(LinkRefused)
			expect(received).toHaveBeenCalledWith(refused)
		})

		it('should let any other failure through', async () => {
			const service = await failingWith(new Error('network down'))

			await expect(
				service.resolveIdentity('apple', 'token', {
					refusal,
				}),
			).rejects.toThrow('network down')
		})

		it('should keep the nonce for the adapter and the choice for itself', async () => {
			const service = await createService()

			await service.resolveIdentity('google', 'valid-token', {
				nonce: 'nonce-1',
				refusal,
			})

			expect(mockAdapter.resolveIdentity).toHaveBeenLastCalledWith(
				'valid-token',
				{
					nonce: 'nonce-1',
				},
			)
		})
	})
})
