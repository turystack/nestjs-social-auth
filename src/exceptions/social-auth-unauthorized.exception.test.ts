import type { ArgumentsHost } from '@nestjs/common'
import { Logger } from '@nestjs/common'
import { AppError, UnauthorizedError } from '@turystack/exceptions'
import { AppErrorTransform } from '@turystack/nestjs-server'
import { describe, expect, it, vi } from 'vitest'

import { SocialAuthUnauthorizedException } from '@/exceptions/social-auth-unauthorized.exception.js'

/**
 * The body the real `AppErrorTransform` of `@turystack/nestjs-server` writes
 * for `error` — the wire, not the instance.
 */
function bodyOf(error: Error): unknown {
	let body: unknown
	const response = {
		headersSent: false,
		json(sent: unknown) {
			body = sent
			return response
		},
		status() {
			return response
		},
	}
	const quiet = [
		vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined),
		vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined),
	]

	new AppErrorTransform().catch(error, {
		switchToHttp: () => ({
			getResponse: () => response,
		}),
	} as unknown as ArgumentsHost)

	for (const spy of quiet) {
		spy.mockRestore()
	}

	return body
}

describe('SocialAuthUnauthorizedException', () => {
	it('is a 401 with the code social_auth.unauthorized and a human message', () => {
		const error = new SocialAuthUnauthorizedException()

		expect(error).toBeInstanceOf(AppError)
		expect(error).toBeInstanceOf(UnauthorizedError)
		expect(error.code).toBe('social_auth.unauthorized')
		expect(error.message).toBe('Social authentication failed.')
		expect(error.statusCode).toBe(401)
		expect(error.metadata).toBeUndefined()
		expect(SocialAuthUnauthorizedException.code).toBe(
			'social_auth.unauthorized',
		)
	})

	it('keeps the code when the message is specific', () => {
		const error = new SocialAuthUnauthorizedException(
			'Provider "apple" is not configured.',
		)

		expect(error.code).toBe('social_auth.unauthorized')
		expect(error.message).toBe('Provider "apple" is not configured.')
	})
})

describe('SocialAuthUnauthorizedException on the wire', () => {
	it('answers status_code, code and message — snake_case', () => {
		const body = bodyOf(new SocialAuthUnauthorizedException())

		expect(body).toEqual({
			code: 'social_auth.unauthorized',
			message: 'Social authentication failed.',
			status_code: 401,
		})
		expect(body).not.toHaveProperty('statusCode')
	})
})
