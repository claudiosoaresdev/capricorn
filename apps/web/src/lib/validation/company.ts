import { z } from 'zod'

import { emailField, msg } from './auth'

/** Nome da empresa: 1–100 caracteres depois de aparar (como a API). */
export const createCompanySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { ...msg('companyNameRequired'), abort: true })
    .max(100, msg('nameTooLong')),
})
export type CreateCompanyInput = z.infer<typeof createCompanySchema>

/** Convite: e-mail e papel (ninguém é convidado como Dono). */
export const inviteSchema = z.object({
  email: emailField,
  role: z.enum(['admin', 'member']),
})
export type InviteInput = z.infer<typeof inviteSchema>
