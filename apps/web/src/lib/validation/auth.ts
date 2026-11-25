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
  | 'passwordRequired'
  | 'passwordTooShort'
  | 'passwordTooLong'

const msg = (error: ValidationMessage) => ({ error })

const nameField = z
  .string()
  .trim()
  .min(1, { ...msg('nameRequired'), abort: true })
  .max(100, msg('nameTooLong'))

const emailField = z
  .string()
  .trim()
  .min(1, { ...msg('emailRequired'), abort: true })
  .pipe(z.email(msg('emailInvalid')))

/** Sem `trim`: espaços contam, como na API. */
const passwordField = z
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

export const signUpSchema = z.object({
  name: nameField,
  email: emailField,
  password: passwordField,
})
export type SignUpInput = z.infer<typeof signUpSchema>

export const forgotPasswordSchema = z.object({ email: emailField })
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>

export const resetPasswordSchema = z.object({ newPassword: passwordField })
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>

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
