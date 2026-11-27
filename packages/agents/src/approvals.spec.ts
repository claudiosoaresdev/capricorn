import { describe, expect, it } from 'vitest'

import {
  APPROVAL_STATUSES,
  APPROVAL_TTL_MS,
  APPROVAL_TYPES,
  APPROVAL_WARN_MS,
  hireProposalSchema,
  UNDO_WINDOW_MS,
} from './approvals.ts'

describe('hireProposalSchema', () => {
  it('aceita squad existente ou novo e recusa os dois juntos ou nenhum', () => {
    expect(
      hireProposalSchema.safeParse({
        roleId: 'marketing.copywriter',
        squad: { id: 's1' },
        reason: 'Falta redator',
      }).success,
    ).toBe(true)
    expect(
      hireProposalSchema.safeParse({
        roleId: 'marketing.copywriter',
        squad: { newName: ' Squad Docs ' },
        reason: 'x',
      }).data?.squad,
    ).toEqual({ newName: 'Squad Docs' })
    expect(
      hireProposalSchema.safeParse({ roleId: 'r', squad: {}, reason: 'x' })
        .success,
    ).toBe(false)
    expect(
      hireProposalSchema.safeParse({
        roleId: 'r',
        squad: { id: 's1' },
        reason: 'a'.repeat(501),
      }).success,
    ).toBe(false)
  })

  it('prazos do Paper', () => {
    expect(APPROVAL_TTL_MS).toBe(24 * 3600_000)
    expect(APPROVAL_WARN_MS).toBe(20 * 3600_000)
    expect(UNDO_WINDOW_MS).toBe(30_000)
  })

  it('lista os tipos e os estados', () => {
    expect(APPROVAL_TYPES).toContain('hire')
    expect(APPROVAL_STATUSES).toContain('executed')
  })
})
