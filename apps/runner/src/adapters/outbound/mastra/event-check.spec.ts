import { describe, expect, it } from 'vitest'

import { feedPostPayload, planProposedPayload } from '@capricorn/agents'

import { checkEvent } from './event-check.js'

describe('checkEvent', () => {
  it('validates with the exact event schema, filling only the envelope', () => {
    const result = checkEvent(feedPostPayload, {
      type: 'feed.post',
      kind: 'message',
      text: 'Oi',
      targetSquadId: null,
    })
    expect(result).toEqual({
      ok: true,
      data: {
        type: 'feed.post',
        runId: 'run',
        agentId: 'agent',
        kind: 'message',
        text: 'Oi',
        targetSquadId: null,
      },
    })
  })

  it('lists the issues in pt-BR, dropping the root from the path', () => {
    expect(
      checkEvent(
        planProposedPayload,
        { type: 'plan.proposed', plan: null },
        'plan',
      ),
    ).toEqual({
      ok: false,
      why: 'Entrada inválida: esperava um objeto, recebeu um valor "nulo"',
    })
    expect(
      checkEvent(feedPostPayload, {
        type: 'feed.post',
        kind: 'message',
        text: 1,
        targetSquadId: null,
      }),
    ).toEqual({
      ok: false,
      why: 'text: Entrada inválida: esperava um texto, recebeu um número',
    })
  })
})
