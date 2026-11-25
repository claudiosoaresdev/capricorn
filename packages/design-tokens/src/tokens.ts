/**
 * Tokens do Capricorn em TypeScript, espelho de `theme.css`.
 * Use quando a cor precisa existir fora do CSS (canvas, e-mail, gráfico).
 * Na interface, prefira sempre as classes do Tailwind (`bg-primary`, `text-live-text`).
 */

export const lightColors = {
  text: '#16121c',
  'text-muted': '#5f5869',
  'text-placeholder': '#6e6779',
  'text-disabled': '#b4aebc',
  'on-dark': '#ffffff',
  'on-dark-muted': '#ffffff59',
  'on-primary': '#ffffff',
  surface: '#ffffff',
  'fill-1': '#f6f4f8',
  'fill-2': '#eeebf2',
  border: '#e3dfe8',
  'border-hover': '#c9c3d1',
  divider: '#eeebf2',
  'tint-hover': '#16121c0a',
  'tint-pressed': '#16121c14',
  'tint-selected': '#fff0f6',
  overlay: '#16121c66',
  primary: '#d4136f',
  'primary-hover': '#bd1063',
  'primary-pressed': '#a10d53',
  'primary-bg': '#ffe6f1',
  'primary-text': '#a10d53',
  neon: '#ff3d9a',
  live: '#22e3a0',
  'live-bg': '#ddfbef',
  'live-text': '#047a55',
  info: '#0a7891',
  'info-bg': '#ddf6fb',
  warn: '#e0a100',
  'warn-bg': '#fff3d6',
  'warn-text': '#8a5300',
  danger: '#c8321e',
  'danger-bg': '#ffe9e4',
  'danger-text': '#a32714',
  focus: '#0a7891',
  'brand-ink': '#0d0b14',
  'brand-pink': '#ff2e88',
  'brand-acid': '#a3ff12',
  'brand-cyan': '#29d8ff',
  'brand-haze': '#f3f1f6',
  'agent-red': '#ee1b4f',
  'agent-green': '#22ee6e',
  'agent-violet': '#6b3cff',
  'agent-iris': '#1e6bff',
  'ext-github': '#181717',
  'ext-slack': '#4a154b',
  'ext-discord': '#5865f2',
  'ext-linear': '#5e6ad2',
} as const

export type ColorToken = keyof typeof lightColors

/** Tema escuro · Night City: só os papéis que mudam de valor. */
export const darkColors = {
  text: '#f4f1f8',
  'text-muted': '#a39db0',
  'text-placeholder': '#8e879e',
  'text-disabled': '#4e485c',
  'on-primary': '#0d0b14',
  surface: '#0d0b14',
  'fill-1': '#16131f',
  'fill-2': '#201c2b',
  border: '#2c2738',
  'border-hover': '#443d57',
  divider: '#201c2b',
  'tint-hover': '#ffffff0d',
  'tint-pressed': '#ffffff17',
  'tint-selected': '#ff2e881f',
  primary: '#ff2e88',
  'primary-hover': '#ff5fa3',
  'primary-bg': '#3a1028',
  'primary-text': '#ff7ab5',
  live: '#a3ff12',
  'live-bg': '#1e2a0c',
  'live-text': '#a3ff12',
  info: '#29d8ff',
  'info-bg': '#0b2a33',
  warn: '#ffc233',
  'warn-bg': '#33260a',
  'warn-text': '#ffc233',
  danger: '#ff5a3d',
  'danger-bg': '#3a140e',
  'danger-text': '#ff8a73',
  focus: '#29d8ff',
} as const satisfies Partial<Record<ColorToken, string>>

export type Theme = 'light' | 'dark'

/** Valor de uma cor no tema pedido (cai no claro quando o papel não muda). */
export function colorFor(token: ColorToken, theme: Theme = 'light'): string {
  if (theme === 'dark' && token in darkColors) {
    return darkColors[token as keyof typeof darkColors]
  }
  return lightColors[token]
}

/** Hierarquia de qualidade: nome + barras + cor, sempre juntos. */
export const ranks = [
  {
    id: 'recruta',
    label: 'Recruta',
    level: 1,
    minScore: 0,
    color: 'text-muted',
  },
  { id: 'operador', label: 'Operador', level: 2, minScore: 50, color: 'info' },
  {
    id: 'especialista',
    label: 'Especialista',
    level: 3,
    minScore: 70,
    color: 'live-text',
  },
  { id: 'elite', label: 'Elite', level: 4, minScore: 85, color: 'primary' },
  { id: 'lenda', label: 'Lenda', level: 5, minScore: 95, color: 'text' },
] as const satisfies readonly {
  id: string
  label: string
  level: number
  minScore: number
  color: ColorToken
}[]

export type Rank = (typeof ranks)[number]
export type RankId = Rank['id']

/** Barras do rank (▮ por nível) para ler o rank sem cor. */
export function rankBars(rank: RankId): string {
  const found = ranks.find((r) => r.id === rank)
  return '▮'.repeat(found?.level ?? 1)
}

/** Rank pela nota (0–100) e quanto falta para o próximo. */
export function rankForScore(score: number): {
  rank: Rank
  next: Rank | null
  missing: number
} {
  const clamped = Math.max(0, Math.min(100, score))
  let index = 0
  ranks.forEach((r, i) => {
    if (clamped >= r.minScore) index = i
  })
  const rank = ranks[index] as Rank
  const next = (ranks[index + 1] as Rank | undefined) ?? null
  return { rank, next, missing: next ? next.minScore - clamped : 0 }
}

/** Status do agente: ponto + palavra. A cor nunca aparece sozinha. */
export const agentStatuses = {
  ocioso: {
    label: 'Ocioso',
    dot: 'text-disabled',
    text: 'text-muted',
    bg: 'fill-2',
  },
  trabalhando: {
    label: 'Trabalhando',
    dot: 'live',
    text: 'live-text',
    bg: 'live-bg',
  },
  'sua-vez': {
    label: 'Sua vez',
    dot: 'primary',
    text: 'primary-text',
    bg: 'primary-bg',
  },
  esperando: { label: 'Esperando', dot: 'info', text: 'info', bg: 'info-bg' },
  pausado: { label: 'Pausado', dot: 'warn', text: 'warn-text', bg: 'warn-bg' },
  falhou: {
    label: 'Falhou',
    dot: 'danger',
    text: 'danger-text',
    bg: 'danger-bg',
  },
} as const satisfies Record<
  string,
  { label: string; dot: ColorToken; text: ColorToken; bg: ColorToken }
>

export type AgentStatus = keyof typeof agentStatuses
