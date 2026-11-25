import { z } from 'zod'

import { msg, passwordField, sixDigits } from './auth'

/** Limite do nome do aparelho na API (mesmo `z.string().max(40)`). */
export const DEVICE_NAME_MAX_CHARS = 40

export const renameSessionSchema = z.object({
  deviceName: z
    .string()
    .trim()
    .min(1, { ...msg('deviceNameRequired'), abort: true })
    .max(DEVICE_NAME_MAX_CHARS, msg('deviceNameTooLong')),
})
export type RenameSessionInput = z.infer<typeof renameSessionSchema>

/** A senha atual só precisa existir: quem confere é a API. */
const currentPasswordField = z.string().min(1, msg('currentPasswordRequired'))

export const changePasswordSchema = z.object({
  currentPassword: currentPasswordField,
  newPassword: passwordField,
})
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>

/** Ligar as duas etapas (passo 1): a API pede a senha antes do QR. */
export const setupTwoFactorSchema = z.object({
  currentPassword: currentPasswordField,
})
export type SetupTwoFactorInput = z.infer<typeof setupTwoFactorSchema>

export const disableTwoFactorSchema = z.object({
  currentPassword: currentPasswordField,
  code: sixDigits,
})
export type DisableTwoFactorInput = z.infer<typeof disableTwoFactorSchema>
