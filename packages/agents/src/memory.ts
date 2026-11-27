import { z } from 'zod'

/** Limites do perfil: até 20 itens por lista, cada um de 1 a 200 caracteres depois do trim. */
const PROFILE_ITEMS = 20
const PROFILE_ITEM_CHARS = 200

const profileList = z
  .array(z.string().trim().min(1).max(PROFILE_ITEM_CHARS))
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
