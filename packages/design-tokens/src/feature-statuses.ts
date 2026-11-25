/**
 * Status de ciclo de vida de uma funcionalidade (Paper › 9 · Funcionalidades).
 * Sempre ícone + palavra; a cor nunca aparece sozinha.
 *
 * `shape` diz qual ícone desenhar (16 px):
 * - `dashed`: círculo tracejado · `dashed-dot`: tracejado com miolo
 * - `progress`: anel `fill-2` com arco do progresso do plano
 * - `alert`: círculo `bg` com ! · `check`: círculo `bg` com ✓
 * - `warning`: triângulo · `slashed`: círculo cortado
 */

import type { ColorToken } from './tokens.ts'

export const featureStatusOrder = [
  'ideia',
  'planejada',
  'em-construcao',
  'em-revisao',
  'no-ar',
  'desatualizada',
  'descontinuada',
] as const

export type FeatureStatus = (typeof featureStatusOrder)[number]

export interface FeatureStatusStyle {
  label: string
  /** Quando usar, em uma frase. */
  meaning: string
  shape:
    | 'dashed'
    | 'dashed-dot'
    | 'progress'
    | 'alert'
    | 'check'
    | 'warning'
    | 'slashed'
  /** Cor do traço do ícone. */
  icon: ColorToken
  /** Cor da palavra. */
  text: ColorToken
  /** Preenchimento do ícone, quando tem. */
  bg?: ColorToken
  /** Risca o nome da funcionalidade. */
  strike?: boolean
}

export const featureStatuses: Record<FeatureStatus, FeatureStatusStyle> = {
  ideia: {
    label: 'Ideia',
    meaning: 'Só a ficha existe. Sem plano.',
    shape: 'dashed',
    icon: 'text-disabled',
    text: 'text-muted',
  },
  planejada: {
    label: 'Planejada',
    meaning: 'Tem plano aprovado, ninguém começou.',
    shape: 'dashed-dot',
    icon: 'info',
    text: 'info',
  },
  'em-construcao': {
    label: 'Em construção',
    meaning: 'Agentes trabalhando no plano.',
    shape: 'progress',
    icon: 'live',
    text: 'live-text',
  },
  'em-revisao': {
    label: 'Em revisão',
    meaning: 'PR aberto. Sua vez de aprovar.',
    shape: 'alert',
    icon: 'primary-text',
    text: 'primary-text',
    bg: 'primary-bg',
  },
  'no-ar': {
    label: 'No ar',
    meaning: 'Em produção e em dia com o código.',
    shape: 'check',
    icon: 'live-text',
    text: 'live-text',
    bg: 'live-bg',
  },
  desatualizada: {
    label: 'Desatualizada',
    meaning: 'O código ligado mudou depois da última verificação.',
    shape: 'warning',
    icon: 'warn',
    text: 'warn-text',
    bg: 'warn-bg',
  },
  descontinuada: {
    label: 'Descontinuada',
    meaning: 'Saiu do produto. A ficha fica.',
    shape: 'slashed',
    icon: 'text-muted',
    text: 'text-muted',
    strike: true,
  },
}

/**
 * Desatualizada é calculada, nunca marcada à mão: uma funcionalidade no ar
 * com commits nos arquivos ligados depois da última verificação fica Desatualizada;
 * verificada de novo (0 commits), volta a No ar. Os outros status não mudam.
 */
export function resolveFeatureStatus(
  status: FeatureStatus,
  commitsSinceVerification: number,
): FeatureStatus {
  if (
    !Number.isInteger(commitsSinceVerification) ||
    commitsSinceVerification < 0
  ) {
    throw new RangeError(
      `commitsSinceVerification deve ser um inteiro ≥ 0, recebido ${commitsSinceVerification}`,
    )
  }
  if (status !== 'no-ar' && status !== 'desatualizada') return status
  return commitsSinceVerification > 0 ? 'desatualizada' : 'no-ar'
}
