import { api } from '@/lib/api/client'
import type { AccessTokenReply, LoginReply } from '@/lib/api/types'
import type { ChangePasswordInput } from '@/lib/validation/account'
import type { SignUpInput } from '@/lib/validation/auth'

/** Cadastro e login: `/auth/*` da API (o refresh volta no cookie httpOnly). */

export async function signUp(input: SignUpInput): Promise<void> {
  await api.post('/auth/signup', input)
}

export async function verifyEmail(token: string): Promise<void> {
  await api.post('/auth/verify-email', { token })
}

export async function resendVerification(): Promise<void> {
  await api.post('/auth/verify-email/resend')
}

export async function signIn(input: {
  email: string
  password: string
  deviceName: string
}): Promise<LoginReply> {
  return (await api.post<LoginReply>('/auth/login', input)).data
}

export async function requestLoginCode(input: {
  email: string
  deviceName: string
}): Promise<void> {
  await api.post('/auth/login/code/request', input)
}

export async function verifyLoginCode(input: {
  email: string
  code: string
  deviceName: string
}): Promise<LoginReply> {
  return (await api.post<LoginReply>('/auth/login/code/verify', input)).data
}

export async function verifyTwoFactor(input: {
  challengeToken: string
  deviceName: string
  code?: string
  recoveryCode?: string
}): Promise<AccessTokenReply> {
  return (await api.post<AccessTokenReply>('/auth/2fa/verify', input)).data
}

/** Encerra a sessão na API, que também apaga o cookie do refresh. */
export async function signOut(): Promise<void> {
  await api.post('/auth/logout')
}

export async function forgotPassword(input: { email: string }): Promise<void> {
  await api.post('/auth/password/forgot', input)
}

export async function resetPassword(input: {
  token: string
  newPassword: string
}): Promise<void> {
  await api.post('/auth/password/reset', input)
}

export async function changePassword(
  input: ChangePasswordInput,
): Promise<{ revoked: number }> {
  return (await api.post<{ revoked: number }>('/auth/password/change', input))
    .data
}
