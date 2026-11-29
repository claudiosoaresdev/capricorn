import { describe, expect, it } from 'vitest'

import {
  AGENT_POST_KINDS,
  extractMentions,
  FEED_PAGE_SIZE,
  FEED_POST_TYPES,
} from './feed.ts'

const vex = { agentId: 'id-vex', name: 'Vex' }
const nyx = { agentId: 'id-nyx', name: 'Nyx' }
const iara = { agentId: 'id-iara', name: 'Iara' }
const iara2 = { agentId: 'id-iara-2', name: 'Iara 2' }

describe('feed constants', () => {
  it('match the feed contract', () => {
    expect(FEED_POST_TYPES).toEqual([
      'message',
      'handoff',
      'help_request',
      'report',
      'decision',
      'approval',
      'system',
    ])
    expect(AGENT_POST_KINDS).toEqual(['message', 'help_request', 'decision'])
    expect(FEED_PAGE_SIZE).toBe(50)
  })
})

describe('extractMentions', () => {
  it('matches names ignoring case, without repeating, in text order', () => {
    expect(extractMentions('@vex e @Nyx, @Vex', [nyx, vex])).toEqual([
      'id-vex',
      'id-nyx',
    ])
  })

  it('ignores names outside the list', () => {
    expect(extractMentions('@Rook e @Vex', [vex, nyx])).toEqual(['id-vex'])
    expect(extractMentions('sem menção', [vex])).toEqual([])
  })

  it('needs a whole name and a mention boundary', () => {
    expect(extractMentions('@Vexa', [vex])).toEqual([])
    expect(extractMentions('mail@vex.com', [vex])).toEqual([])
    expect(extractMentions('(@Vex)', [vex])).toEqual(['id-vex'])
  })

  it('prefers the longest name (numbered names)', () => {
    expect(extractMentions('@Iara 2 e @Iara', [iara, iara2])).toEqual([
      'id-iara-2',
      'id-iara',
    ])
  })
  it('collapses repeated spaces like nameKey and skips empty names', () => {
    expect(extractMentions('@Iara  2 pode ver?', [iara, iara2])).toEqual([
      'id-iara-2',
    ])
    expect(
      extractMentions('@ Vex', [{ agentId: 'id-empty', name: '  ' }, vex]),
    ).toEqual([])
  })
})
