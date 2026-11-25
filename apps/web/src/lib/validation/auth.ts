import { z } from 'zod'

import { errorCodeOf } from '../api/errors'

/** Regras de senha da API (packages/auth): code points e bytes UTF-8. */
export const PASSWORD_MIN_CHARS = 12
export const PASSWORD_MAX_BYTES = 72

const utf8 = new TextEncoder()

/** Caracteres como a API conta: code points (um emoji = 1). */
export function passwordChars(password: string): number {
  return [...password].length
}

export function passwordBytes(password: string): number {
  return utf8.encode(password).length
}

/**
 * As mensagens dos esquemas são chaves de `auth.validation` nos catálogos;
 * o formulário traduz (`t(\`validation.${message}\`)`).
 */
export type ValidationMessage =
  | 'nameRequired'
  | 'nameTooLong'
  | 'emailRequired'
  | 'emailInvalid'
  | 'confirmEmailRequired'
  | 'emailMismatch'
  | 'passwordRequired'
  | 'passwordTooShort'
  | 'passwordTooLong'
  | 'codeInvalid'
  | 'recoveryCodeInvalid'
  | 'currentPasswordRequired'
  | 'deviceNameRequired'
  | 'deviceNameTooLong'
  | 'companyNameRequired'

export const msg = (error: ValidationMessage) => ({ error })

const nameField = z
  .string()
  .trim()
  .min(1, { ...msg('nameRequired'), abort: true })
  .max(100, msg('nameTooLong'))

export const emailField = z
  .string()
  .trim()
  .min(1, { ...msg('emailRequired'), abort: true })
  .pipe(z.email(msg('emailInvalid')))

/** Sem `trim`: espaços contam, como na API. */
export const passwordField = z
  .string()
  .min(1, { ...msg('passwordRequired'), abort: true })
  .refine(
    (password) => passwordChars(password) >= PASSWORD_MIN_CHARS,
    msg('passwordTooShort'),
  )
  .refine(
    (password) => passwordBytes(password) <= PASSWORD_MAX_BYTES,
    msg('passwordTooLong'),
  )

/** Compara e-mails como a pessoa os lê: sem espaços nas pontas e sem caixa. */
export function sameEmail(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/**
 * Formulário de cadastro: `confirmEmail` só existe na tela (não vai para a
 * API) e precisa bater com o e-mail; o erro aparece no campo de confirmação.
 */
export const signUpSchema = z
  .object({
    name: nameField,
    email: emailField,
    confirmEmail: z
      .string()
      .trim()
      .min(1, { ...msg('confirmEmailRequired'), abort: true }),
    password: passwordField,
  })
  .refine((input) => sameEmail(input.email, input.confirmEmail), {
    ...msg('emailMismatch'),
    path: ['confirmEmail'],
  })
export type SignUpFormInput = z.infer<typeof signUpSchema>

/** Corpo de `POST /auth/signup`: o formulário sem a confirmação do e-mail. */
export type SignUpInput = Omit<SignUpFormInput, 'confirmEmail'>

export const forgotPasswordSchema = z.object({ email: emailField })
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>

export const resetPasswordSchema = z.object({ newPassword: passwordField })
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>

/** Aceitar convite sem conta: o e-mail é o do convite (não vai no corpo). */
export const acceptInviteSchema = z.object({
  name: nameField,
  password: passwordField,
})
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>

/** Login: a senha só precisa existir (regras de tamanho são do cadastro). */
export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, msg('passwordRequired')),
})
export type LoginInput = z.infer<typeof loginSchema>

/** Pedir o código de entrar por e-mail. */
export const requestLoginCodeSchema = z.object({ email: emailField })
export type RequestLoginCodeInput = z.infer<typeof requestLoginCodeSchema>

export const sixDigits = z.string().regex(/^\d{6}$/, msg('codeInvalid'))

/** Código de entrar recebido por e-mail: 6 dígitos (como a API). */
export const loginCodeSchema = z.object({ code: sixDigits })
export type LoginCodeInput = z.infer<typeof loginCodeSchema>

/** Código do app autenticador: 6 dígitos (como a API). */
export const twoFactorCodeSchema = z.object({ code: sixDigits })
export type TwoFactorCodeInput = z.infer<typeof twoFactorCodeSchema>

/** Código de recuperação `xxxx-xxxx` (a API normaliza a caixa). */
export const recoveryCodeSchema = z.object({
  recoveryCode: z
    .string()
    .trim()
    .regex(/^[a-z0-9]{4}-[a-z0-9]{4}$/i, msg('recoveryCodeInvalid')),
})
export type RecoveryCodeInput = z.infer<typeof recoveryCodeSchema>

/**
 * 422 `weak_password` / `password_too_long` da API viram erro no campo de
 * senha (mesma mensagem da validação local); o resto fica para o aviso geral.
 */
export function apiPasswordError(error: unknown): ValidationMessage | null {
  switch (errorCodeOf(error)) {
    case 'weak_password':
      return 'passwordTooShort'
    case 'password_too_long':
      return 'passwordTooLong'
    default:
      return null
  }
}
