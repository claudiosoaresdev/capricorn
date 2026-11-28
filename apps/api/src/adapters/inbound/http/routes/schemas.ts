import { z } from 'zod'

import { DEVICE_NAME_MAX_CHARS } from '@capricorn/auth'

/** Campos repetidos entre as rotas de auth, empresa e convite, com mensagens em pt-BR. */

export const emailField = z
  .string({ error: 'Informe o e-mail.' })
  .trim()
  .pipe(z.email({ error: 'E-mail inválido.' }))

export const nameField = z
  .string({ error: 'Informe o nome.' })
  .trim()
  .min(1, { error: 'Informe o nome.' })
  .max(100, { error: 'Use até 100 caracteres.' })

/** Limite do caminho de uma pasta no computador da pessoa. */
const PATH_MAX_CHARS = 1024

/** Caminho de pasta no disco do runner (janela "Abrir projeto"): presença e tamanho máximo. */
export const pathField = z
  .string({ error: 'Informe o caminho da pasta.' })
  .min(1, { error: 'Informe o caminho da pasta.' })
  .max(PATH_MAX_CHARS, { error: `Use até ${PATH_MAX_CHARS} caracteres.` })

/** Só a presença: tamanho mínimo e máximo (code points e bytes) é regra do caso de uso. */
export const passwordField = z
  .string({ error: 'Informe a senha.' })
  .min(1, { error: 'Informe a senha.' })

export const deviceNameField = z
  .string({ error: 'Informe o nome do aparelho.' })
  .trim()
  .min(1, { error: 'Informe o nome do aparelho.' })
  .max(DEVICE_NAME_MAX_CHARS, {
    error: `Use até ${DEVICE_NAME_MAX_CHARS} caracteres.`,
  })

export const tokenField = z
  .string({ error: 'Token ausente.' })
  .trim()
  .min(1, { error: 'Token ausente.' })

/** Código de 6 dígitos (e-mail ou app autenticador). */
export const sixDigitCodeField = z
  .string({ error: 'Informe o código.' })
  .trim()
  .regex(/^\d{6}$/, { error: 'O código tem 6 dígitos.' })

/** `xxxx-xxxx`; o caso de uso normaliza (minúsculas, sem espaços). */
export const recoveryCodeField = z
  .string({ error: 'Informe o código de recuperação.' })
  .trim()
  .regex(/^[a-z0-9]{4}-[a-z0-9]{4}$/i, {
    error: 'O código de recuperação tem o formato xxxx-xxxx.',
  })

export const idParam = z.string().min(1)

export const tokenPairResponse = z.object({
  accessToken: z.string(),
  /** Só para os apps (sem `Origin`): o web recebe o refresh no cookie httpOnly `cap_refresh`. */
  refreshToken: z.string().optional(),
  sessionId: z.string(),
  expiresIn: z.literal(900),
})

export const mfaChallengeResponse = z.object({
  mfaRequired: z.literal(true),
  challengeToken: z.string(),
  expiresIn: z.literal(300),
})

/** Login com senha ou código: tokens, ou o desafio das duas etapas. */
export const loginResponse = z.union([tokenPairResponse, mfaChallengeResponse])

/** Esquema de segurança das rotas que exigem `Authorization: Bearer`. */
export const bearerSecurity = [{ bearerAuth: [] }]

/** 202/204: a resposta não tem corpo. */
export const noContent = z.void().describe('Sem corpo')
