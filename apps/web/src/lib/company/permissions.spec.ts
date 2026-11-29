import { describe, expect, it } from 'vitest'

import { companyPermissions } from './permissions'

const company = (role: 'owner' | 'admin' | 'member') => ({
  companyId: 'c1',
  name: 'Capricorn Labs',
  role,
  projectIds: role === 'member' ? ['p1'] : [],
})

describe('companyPermissions (espelho do CASL de @capricorn/authz)', () => {
  it('Dono convida Admin e Membro, vê convites e mexe em todos', () => {
    const can = companyPermissions('u1', company('owner'))
    expect(can.invite).toBe(true)
    expect(can.inviteRoles).toEqual(['admin', 'member'])
    expect(can.seeInvites).toBe(true)
    expect(can.revokeInvite).toBe(true)
    expect(can.rolesFor({ role: 'owner' })).toEqual([
      'owner',
      'admin',
      'member',
    ])
    expect(can.rolesFor({ role: 'member' })).toEqual([
      'owner',
      'admin',
      'member',
    ])
    expect(can.remove({ role: 'owner' })).toBe(true)
    expect(can.manageMembers).toBe(true)
  })

  it('Admin não mexe em Dono nem promove a Dono', () => {
    const can = companyPermissions('u1', company('admin'))
    expect(can.invite).toBe(true)
    expect(can.inviteRoles).toEqual(['admin', 'member'])
    expect(can.rolesFor({ role: 'owner' })).toEqual([])
    expect(can.rolesFor({ role: 'admin' })).toEqual(['admin', 'member'])
    expect(can.rolesFor({ role: 'member' })).toEqual(['admin', 'member'])
    expect(can.remove({ role: 'owner' })).toBe(false)
    expect(can.remove({ role: 'member' })).toBe(true)
    expect(can.manageMembers).toBe(true)
  })

  it('Membro só lê: sem convidar, sem papéis, sem remover', () => {
    const can = companyPermissions('u1', company('member'))
    expect(can.invite).toBe(false)
    expect(can.inviteRoles).toEqual([])
    expect(can.seeInvites).toBe(false)
    expect(can.revokeInvite).toBe(false)
    expect(can.rolesFor({ role: 'member' })).toEqual([])
    expect(can.remove({ role: 'member' })).toBe(false)
    expect(can.manageMembers).toBe(false)
  })

  it('Dono e Admin contratam agentes; Membro não', () => {
    expect(companyPermissions('u1', company('owner')).hireAgent).toBe(true)
    expect(companyPermissions('u1', company('admin')).hireAgent).toBe(true)
    expect(companyPermissions('u1', company('member')).hireAgent).toBe(false)
  })

  it('Dono e Admin mudam os limites do mês; Membro só lê', () => {
    expect(companyPermissions('u1', company('owner')).editLimits).toBe(true)
    expect(companyPermissions('u1', company('admin')).editLimits).toBe(true)
    expect(companyPermissions('u1', company('member')).editLimits).toBe(false)
  })

  it('Dono e Admin mudam equipes e squads; Membro só lê', () => {
    expect(companyPermissions('u1', company('owner')).manageTeams).toBe(true)
    expect(companyPermissions('u1', company('admin')).manageTeams).toBe(true)
    expect(companyPermissions('u1', company('member')).manageTeams).toBe(false)
  })

  it('Dono e Admin abrem pasta como projeto; Membro não', () => {
    expect(companyPermissions('u1', company('owner')).openFolder).toBe(true)
    expect(companyPermissions('u1', company('admin')).openFolder).toBe(true)
    expect(companyPermissions('u1', company('member')).openFolder).toBe(false)
  })

  it('Dono e Admin revogam exceções do projeto; Membro só vê', () => {
    expect(companyPermissions('u1', company('owner')).revokeException).toBe(
      true,
    )
    expect(companyPermissions('u1', company('admin')).revokeException).toBe(
      true,
    )
    expect(companyPermissions('u1', company('member')).revokeException).toBe(
      false,
    )
  })

  it('Dono e Admin editam a matriz e dão exceções; Membro não', () => {
    for (const role of ['owner', 'admin'] as const) {
      const can = companyPermissions('u1', company(role))
      expect(can.editPermissions).toBe(true)
      expect(can.grantException).toBe(true)
    }
    const member = companyPermissions('u1', company('member'))
    expect(member.editPermissions).toBe(false)
    expect(member.grantException).toBe(false)
  })
})
