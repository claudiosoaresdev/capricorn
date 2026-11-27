import type { Personality } from '@/lib/api/types'

/** Eixo da personalidade (a frase, `blurb`, fica à parte). */
export type PersonalityAxis = keyof Omit<Personality, 'blurb'>

/** Os quatro eixos e seus valores, na ordem da tela (spec 6.4). */
export const PERSONALITY_AXES = {
  tone: ['direct', 'warm', 'formal', 'humorous'],
  pace: ['concise', 'detailed'],
  stance: ['cautious', 'bold'],
  reporting: ['bullets', 'narrative'],
} as const satisfies {
  [K in PersonalityAxis]: readonly Personality[K][]
}

export const PERSONALITY_AXIS_KEYS = Object.keys(
  PERSONALITY_AXES,
) as PersonalityAxis[]

/** A frase da personalidade: de 1 a 160 caracteres. */
export const BLURB_MAX = 160
