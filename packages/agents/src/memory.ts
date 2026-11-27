import { z } from 'zod'

/** Limites do perfil: até 20 itens por lista, cada um de 1 a 200 caracteres depois de normalizado. */
const PROFILE_ITEMS = 20
const PROFILE_ITEM_CHARS = 200

/** Quebras de linha, tabs e caracteres de controle viram um espaço só: cada item é uma linha do prompt. */
const BREAKS = /[\s\p{Cc}]+/gu

/** Deixa o texto numa linha só: junta espaços, quebras e caracteres de controle num espaço e apara as pontas. */
export const toOneLine = (text: string): string =>
  text.replace(BREAKS, ' ').trim()

const profileList = z
  .array(z.string().overwrite(toOneLine).min(1).max(PROFILE_ITEM_CHARS))
  .max(PROFILE_ITEMS)

/** Perfil da memória do agente (spec 6.6): o que ele aprendeu e quer lembrar. */
export const memoryProfileSchema = z.object({
  company: profileList,
  people: profileList,
  work: profileList,
})

export type MemoryProfile = {
  company: string[]
  people: string[]
  work: string[]
}

export const EMPTY_PROFILE: MemoryProfile = {
  company: [],
  people: [],
  work: [],
}
