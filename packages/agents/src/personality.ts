import { z } from 'zod'

import { AGENT_FACES, type AgentIconScheme } from '@capricorn/design-tokens'

import type { AgentRole } from './roles.ts'

type Random = () => number

const pick = <T>(items: readonly T[], random: Random): T =>
  items[Math.floor(random() * items.length)] as T

const TONES = ['direct', 'warm', 'formal', 'humorous'] as const
const PACES = ['concise', 'detailed'] as const
const STANCES = ['cautious', 'bold'] as const
const REPORTINGS = ['bullets', 'narrative'] as const

export type Tone = (typeof TONES)[number]
export type Pace = (typeof PACES)[number]
export type Stance = (typeof STANCES)[number]
export type Reporting = (typeof REPORTINGS)[number]

export interface PersonalityAxes {
  tone: Tone
  pace: Pace
  stance: Stance
  reporting: Reporting
}

export type Personality = PersonalityAxes & { blurb: string }

export const PERSONALITY_LABELS: Record<
  Tone | Pace | Stance | Reporting,
  string
> = {
  direct: 'direto',
  warm: 'caloroso',
  formal: 'formal',
  humorous: 'bem-humorado',
  concise: 'conciso',
  detailed: 'detalhista',
  cautious: 'cauteloso',
  bold: 'ousado',
  bullets: 'bullet points',
  narrative: 'narrativa',
}

export const AXIS_LABELS: Record<keyof PersonalityAxes, string> = {
  tone: 'Tom',
  pace: 'Ritmo',
  stance: 'Postura',
  reporting: 'Jeito de reportar',
}

export const personalitySchema = z.object({
  tone: z.enum(TONES),
  pace: z.enum(PACES),
  stance: z.enum(STANCES),
  reporting: z.enum(REPORTINGS),
  blurb: z.string().min(1).max(160),
})

export function drawAgentIcon(random: Random): {
  face: number
  scheme: AgentIconScheme
} {
  const face = 1 + Math.floor(random() * AGENT_FACES)
  const scheme = random() < 0.5 ? 'a' : 'b'
  return { face, scheme }
}

const BLURB_TONE: Record<Tone, string> = {
  direct: 'Vai direto ao ponto',
  warm: 'Fala com calma e carinho',
  formal: 'Fala com formalidade',
  humorous: 'Fala com bom humor',
}
const BLURB_PACE: Record<Pace, string> = {
  concise: 'gasta poucas palavras',
  detailed: 'explica cada passo',
}
const BLURB_STANCE: Record<Stance, string> = {
  cautious: 'testa a ideia pequena antes de apostar alto',
  bold: 'aposta alto sem medo de errar',
}
const BLURB_REPORTING: Record<Reporting, string> = {
  bullets: 'manda o resumo em tópicos',
  narrative: 'conta o resumo em forma de texto corrido',
}

/** Uma frase de "jeito de ser", montada dos eixos. */
export function personalityBlurb(axes: PersonalityAxes): string {
  return `“${BLURB_TONE[axes.tone]}, ${BLURB_PACE[axes.pace]}, ${BLURB_STANCE[axes.stance]} e ${BLURB_REPORTING[axes.reporting]}.”`
}

export function drawPersonality(random: Random): Personality {
  const axes: PersonalityAxes = {
    tone: pick(TONES, random),
    pace: pick(PACES, random),
    stance: pick(STANCES, random),
    reporting: pick(REPORTINGS, random),
  }
  return { ...axes, blurb: personalityBlurb(axes) }
}

const SAMPLE_OPENER: Record<Tone, string> = {
  direct: 'Resumo rápido.',
  warm: 'Oi! Passando para contar como foi.',
  formal: 'Segue o relatório da atividade.',
  humorous: 'Missão cumprida, sem explosões.',
}
const SAMPLE_NEXT: Record<Stance, string> = {
  cautious: 'Antes de avançar, quero validar com um teste pequeno.',
  bold: 'Já sigo para a próxima etapa, sem esperar.',
}

/** Exemplo do painel "Como ela vai reportar": tópicos `• ` ou parágrafo. */
export function reportSample(
  personality: Personality,
  role: AgentRole,
): string {
  const done = (role.responsibilities[0] as string).toLowerCase()
  const next = SAMPLE_NEXT[personality.stance]
  const opener = SAMPLE_OPENER[personality.tone]
  if (personality.reporting === 'bullets') {
    return [`• ${opener}`, `• Feito: ${done}.`, `• ${next}`].join('\n')
  }
  return `${opener} Feito: ${done}. ${next}`
}
