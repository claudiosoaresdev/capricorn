import { z } from 'zod'

import {
  AGENT_POST_KINDS,
  type AgentPostKind,
  feedPostPayload,
} from '@capricorn/agents'

import { checkEvent } from './event-check.js'

export const POST_SENT = 'Postado no feed.'

/** O post que o cérebro entrega (vira `feed.post`). */
export interface FeedPost {
  readonly kind: AgentPostKind
  readonly text: string
  readonly targetSquadId: string | null
}

/** Entrada plana para a ponte MCP: os limites e as regras são do `feedPostPayload`. */
const feedPostInputSchema = z.object({
  kind: z
    .enum(AGENT_POST_KINDS)
    .describe(
      'message (recado), help_request (pedido de ajuda a outro squad) ou decision (decisão tomada)',
    ),
  text: z.string().describe('O texto do post'),
  targetSquadId: z
    .string()
    .optional()
    .describe('Id do squad a quem se pede ajuda (obrigatório no help_request)'),
})
type FeedPostInput = z.infer<typeof feedPostInputSchema>

const notSent = (why: string) => `Post não enviado: ${why}`

/**
 * Tool `feed_post` (`mcp__capricorn__feed_post`): posta no feed do projeto. Valida com o `feedPostPayload`
 * (`help_request` precisa de `targetSquadId`); válido vai para `onPost`, que vira o evento `feed.post`.
 * Inválido volta como texto, sem enviar nada.
 */
export const createFeedPostTool = (onPost: (post: FeedPost) => void) => ({
  description:
    'Posta no feed do projeto: um recado (message), uma decisão (decision) ou um pedido de ajuda a outro squad (help_request, com o targetSquadId do squad).',
  inputSchema: feedPostInputSchema,
  execute: (input: FeedPostInput): Promise<string> => {
    const checked = checkEvent(feedPostPayload, {
      type: 'feed.post',
      kind: input.kind,
      text: input.text,
      targetSquadId: input.targetSquadId ?? null,
    })
    if (!checked.ok) return Promise.resolve(notSent(checked.why))
    const { kind, text, targetSquadId } = checked.data
    onPost({ kind, text, targetSquadId })
    return Promise.resolve(POST_SENT)
  },
})

export type FeedPostTool = ReturnType<typeof createFeedPostTool>
