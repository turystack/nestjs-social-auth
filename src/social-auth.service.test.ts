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
			// @ts-expect-error only Google and Apple check a nonce.
			service.resolveIdentity('facebook', 'token', {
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
})
