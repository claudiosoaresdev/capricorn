import { signIn } from 'next-auth/react'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { resetAccessToken } from '../api/access-token'
import { errorCodeOf, retryAfterSeconds, SignInError } from '../api/errors'
import { signInWithCredentials } from './sign-in'

vi.mock('next-auth/react', () => ({ signIn: vi.fn() }))
vi.mock('../api/access-token', () => ({ resetAccessToken: vi.fn() }))
const nextAuthSignIn = vi.mocked(signIn)

function result(error?: string, code?: string) {
  return { error, code, status: 200, ok: true, url: error ? null : '/x' }
}

describe('signInWithCredentials', () => {
  beforeEach(() => {
    nextAuthSignIn.mockReset()
    vi.mocked(resetAccessToken).mockReset()
  })

  it('manda o kind e só os campos definidos, sem redirecionar', async () => {
    nextAuthSignIn.mockResolvedValueOnce(result())
    await expect(
      signInWithCredentials('password', {
        email: 'ana@x.dev',
        password: 'senha',
        code: undefined,
      }),
    ).resolves.toBe('signed-in')
    expect(nextAuthSignIn).toHaveBeenCalledWith('credentials', {
      email: 'ana@x.dev',
      password: 'senha',
      kind: 'password',
      redirect: false,
    })
    expect(resetAccessToken).toHaveBeenCalled()
  })

  it('mfa_required → segunda etapa', async () => {
    nextAuthSignIn.mockResolvedValueOnce(
      result('CredentialsSignin', 'mfa_required'),
    )
    await expect(signInWithCredentials('code', {})).resolves.toBe(
      'mfa-required',
    )
  })

  it('código da API vira SignInError', async () => {
    nextAuthSignIn.mockResolvedValueOnce(
      result('CredentialsSignin', 'invalid_credentials'),
    )
    const error = await signInWithCredentials('password', {}).catch(
      (failure: unknown) => failure,
    )
    expect(error).toBeInstanceOf(SignInError)
    expect(errorCodeOf(error)).toBe('invalid_credentials')
    expect(retryAfterSeconds(error)).toBeNull()
  })

  it('rate_limited:<segundos> → código e Retry-After', async () => {
    nextAuthSignIn.mockResolvedValueOnce(
      result('CredentialsSignin', 'rate_limited:690'),
    )
    const error = await signInWithCredentials('password', {}).catch(
      (failure: unknown) => failure,
    )
    expect(errorCodeOf(error)).toBe('rate_limited')
    expect(retryAfterSeconds(error)).toBe(690)
  })

  it('sem código, rede e resposta vazia', async () => {
    nextAuthSignIn.mockResolvedValueOnce(result('Configuration'))
    await expect(signInWithCredentials('password', {})).rejects.toMatchObject({
      code: 'unknown',
    })
    nextAuthSignIn.mockRejectedValueOnce(new TypeError('fetch'))
    const network = await signInWithCredentials('password', {}).catch(
      (failure: unknown) => failure,
    )
    expect(errorCodeOf(network)).toBe('network')
    nextAuthSignIn.mockResolvedValueOnce(undefined as never)
    await expect(signInWithCredentials('password', {})).rejects.toMatchObject({
      code: 'unknown',
    })
  })
})
