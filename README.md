<div align="center">
  <a href="https://tury.dev"><img src="https://tury.dev/logo.svg" alt="Turystack" width="88" height="88" /></a>
  <h1>@turystack/nestjs-social-auth</h1>
  <p>Checks a Google, Facebook, Microsoft or Apple sign-in token in NestJS and returns who it belongs to.</p>
  <p>
    <a href="https://www.npmjs.com/package/@turystack/nestjs-social-auth"><img src="https://img.shields.io/npm/v/@turystack/nestjs-social-auth" alt="npm version" /></a>
    <a href="https://github.com/turystack/nestjs-social-auth/actions/workflows/typecheck.yml"><img src="https://github.com/turystack/nestjs-social-auth/actions/workflows/typecheck.yml/badge.svg?branch=main" alt="Typecheck and Lint" /></a>
    <a href="https://github.com/turystack/nestjs-social-auth/actions/workflows/tests.yml"><img src="https://github.com/turystack/nestjs-social-auth/actions/workflows/tests.yml/badge.svg?branch=main" alt="Tests" /></a>
    <a href="https://github.com/turystack/nestjs-social-auth/actions/workflows/build.yml"><img src="https://github.com/turystack/nestjs-social-auth/actions/workflows/build.yml/badge.svg?branch=main" alt="Build" /></a>
    <a href="https://github.com/turystack/nestjs-social-auth/actions/workflows/tests.yml"><img src="https://img.shields.io/badge/coverage-%E2%89%A585%25%20per%20file-brightgreen" alt="Coverage of at least 85% in every file" /></a>
    <a href="https://www.typescriptlang.org"><img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&amp;logoColor=white" alt="TypeScript" /></a>
    <a href="https://github.com/turystack/nestjs-social-auth/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license" /></a>
  </p>
  <p>
    <a href="https://tury.dev/libs/nestjs-social-auth">Documentation</a> ·
    <a href="https://www.npmjs.com/package/@turystack/nestjs-social-auth">npm</a> ·
    <a href="https://github.com/turystack/nestjs-social-auth/issues">Issues</a>
  </p>
</div>

## What it solves

Social OAuth identity resolution for NestJS: Google, Facebook, Microsoft, and Apple.

- **One call, four providers**, with the profile typed per provider.
- **Tokens of your own apps only:** one issued for another client is refused.
- **No replayed sign-in:** pass the `nonce` you sent, and a Google or Apple token without it is refused.
- **A verified e-mail, or not:** `email_verified` says whether the provider vouches for it.

## Installation

```bash
pnpm add @turystack/nestjs-social-auth
```

### Peer dependencies

The host application provides these:

```bash
pnpm add @nestjs/common @nestjs/core @turystack/exceptions @turystack/nestjs-config reflect-metadata
```

## Example

```ts
import { Injectable, Module } from '@nestjs/common'
import { SocialAuthModule, SocialAuthService } from '@turystack/nestjs-social-auth'

@Injectable()
export class SignInWithGoogle {
  constructor(private readonly socialAuth: SocialAuthService) {}

  async execute(token: string) {
    const profile = await this.socialAuth.resolveIdentity('google', token)

    return { email: profile.email, verified: profile.email_verified }
  }
}

@Module({
  imports: [
    SocialAuthModule.register({
      google: { clientIds: [process.env.GOOGLE_CLIENT_ID!] },
    }),
  ],
  providers: [SignInWithGoogle],
})
export class AppModule {}
```

## Client ids

Google, Apple and Microsoft take every client id the product holds there, the
site's and each app's: an ID token is accepted when its audience is one of them,
and no other. An empty id is ignored; with none left, every token is refused.

```ts
SocialAuthModule.register((config) => ({
  google: {
    clientIds: [
      config.get('GOOGLE_CLIENT_ID') ?? '',
      config.get('GOOGLE_IOS_CLIENT_ID') ?? '',
    ],
  },
}))
```

Facebook has one app (`appId`, `appSecret`) for the site and the apps.

## Nonce

Send a `nonce` to Google or Apple when the sign-in starts, and ask for the same
one when the token comes back:

```ts
await socialAuth.resolveIdentity('google', token, { nonce })
```

A token whose `nonce` claim is missing or different is refused with the same
`social_auth.unauthorized` as any other bad token, so one obtained by another
sign-in cannot be replayed. Both providers return the value as it was sent: hash
it before sending if the original must stay secret, and pass the hash here.

Without `nonce` the claim is not looked at. Only Google and Apple check it; for
Facebook and Microsoft the option does not compile.

## The error of a refused token

A refused token throws a 401, `social_auth.unauthorized`. Where the person is
already signed in — linking an identity to the open account —, a 401 reads as a
session that ended, so the caller picks the error:

```ts
await socialAuth.resolveIdentity(provider, token, {
  refusal: () => new accountExceptions.verificationFailed(),
})
```

It replaces the refusal alone; a network failure passes untouched.

## Documentation

Options, API reference and examples:

**https://tury.dev/libs/nestjs-social-auth**

## Development

```bash
pnpm install
pnpm typecheck
pnpm check
pnpm test
pnpm build
```

## License

[MIT](https://github.com/turystack/nestjs-social-auth/blob/main/LICENSE) © Turystack
