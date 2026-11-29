import { nameKey } from './names.ts'

export const FEED_POST_TYPES = [
  'message',
  'handoff',
  'help_request',
  'report',
  'decision',
  'approval',
  'system',
] as const
export type FeedPostType = (typeof FEED_POST_TYPES)[number]

/** O que o agente posta com `feed_post` (os outros tipos são do sistema). */
export const AGENT_POST_KINDS = ['message', 'help_request', 'decision'] as const
export type AgentPostKind = (typeof AGENT_POST_KINDS)[number]

export const FEED_PAGE_SIZE = 50

const WORD_CHAR = /[\p{L}\p{N}_]/u

/**
 * Agentes mencionados com `@Nome` (comparados por `nameKey`), sem repetição, na ordem do
 * texto. O nome mais longo vence (`@Iara 2` antes de `@Iara`); o `@` precisa abrir a menção
 * (não vale `mail@vex.com`) e o nome precisa terminar ali (não vale `@Vexa`).
 */
export function extractMentions(
  text: string,
  candidates: readonly { agentId: string; name: string }[],
): string[] {
  const keyed = candidates
    .map((candidate) => ({ ...candidate, key: nameKey(candidate.name) }))
    .filter(({ key }) => key !== '')
    .sort((a, b) => b.key.length - a.key.length)
  // como no `nameKey`: espaços seguidos contam como um (`@Iara  2` é a Iara 2)
  const lower = text.replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR')
  const ids: string[] = []
  for (const match of lower.matchAll(/@/g)) {
    const at = match.index
    if (at > 0 && WORD_CHAR.test(lower.charAt(at - 1))) continue
    const found = keyed.find(
      ({ key }) =>
        lower.startsWith(key, at + 1) &&
        !WORD_CHAR.test(lower.charAt(at + 1 + key.length)),
    )
    if (found !== undefined && !ids.includes(found.agentId)) {
      ids.push(found.agentId)
    }
  }
  return ids
}
