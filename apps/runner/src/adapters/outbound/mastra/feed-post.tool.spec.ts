import { describe, expect, it } from 'vitest'

import {
  createFeedPostTool,
  type FeedPost,
  POST_SENT,
} from './feed-post.tool.js'

const recording = () => {
  const seen: FeedPost[] = []
  return { seen, tool: createFeedPostTool((p) => seen.push(p)) }
}

describe('createFeedPostTool', () => {
  it('describes the tool with the flat input', () => {
    const { tool } = recording()
    expect(tool.description).toContain('feed')
    expect(Object.keys(tool.inputSchema.shape)).toEqual([
      'kind',
      'text',
      'targetSquadId',
    ])
  })

  it('a message without target goes to onPost with a null target', async () => {
    const { seen, tool } = recording()
    expect(
      await tool.execute({ kind: 'message', text: 'Layout pronto.' }),
    ).toBe(POST_SENT)
    expect(POST_SENT).toBe('Postado no feed.')
    expect(seen).toEqual([
      { kind: 'message', text: 'Layout pronto.', targetSquadId: null },
    ])
  })

  it('a help_request with targetSquadId is posted', async () => {
    const { seen, tool } = recording()
    expect(
      await tool.execute({
        kind: 'help_request',
        text: 'Preciso dos preços.',
        targetSquadId: 's2',
      }),
    ).toBe(POST_SENT)
    expect(seen).toEqual([
      {
        kind: 'help_request',
        text: 'Preciso dos preços.',
        targetSquadId: 's2',
      },
    ])
  })

  it('help_request without targetSquadId is refused and emits nothing', async () => {
    const { seen, tool } = recording()
    expect(await tool.execute({ kind: 'help_request', text: 'Socorro' })).toBe(
      'Post não enviado: targetSquadId: help_request precisa de targetSquadId',
    )
    expect(seen).toEqual([])
  })

  it('a kind or text the event refuses emits nothing', async () => {
    const { seen, tool } = recording()
    const badKind = await tool.execute({
      kind: 'approval' as never,
      text: 'x',
    })
    const longText = await tool.execute({
      kind: 'message',
      text: 'x'.repeat(4001),
    })
    expect(badKind).toMatch(/^Post não enviado: kind: /)
    expect(longText).toMatch(/^Post não enviado: text: Grande demais/)
    expect(seen).toEqual([])
  })
})
