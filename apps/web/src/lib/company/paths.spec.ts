import { describe, expect, it } from 'vitest'

import {
  agentChatHref,
  agentHref,
  companyHref,
  hireForSquadHref,
  samePageInCompany,
  samePageInProject,
  squadHref,
} from './paths'

describe('caminhos da empresa', () => {
  it('companyHref codifica o id', () => {
    expect(companyHref('c 1', 'people')).toBe(
      '/settings/companies/c%201/people',
    )
  })

  it('samePageInCompany troca só o id; fora das telas de empresa é null', () => {
    expect(samePageInCompany('/settings/companies/c1/permissions', 'c2')).toBe(
      '/settings/companies/c2/permissions',
    )
    expect(samePageInCompany('/settings/companies/c1', 'c2')).toBe(
      '/settings/companies/c2',
    )
    expect(samePageInCompany('/settings/profile', 'c2')).toBeNull()
    expect(samePageInCompany('/', 'c2')).toBeNull()
  })
})

describe('squadHref / hireForSquadHref', () => {
  it('painel do squad e contratar para o squad', () => {
    expect(squadHref('s 1')).toBe('/teams?squad=s%201')
    expect(hireForSquadHref('s 1')).toBe('/agents/hire?squad=s%201')
  })
})

describe('agentHref / agentChatHref', () => {
  it('ficha do agente', () => {
    expect(agentHref('a 1')).toBe('/agents/a%201')
  })

  it('chat no projeto atual; sem projeto, a ficha', () => {
    expect(agentChatHref('a1', 'p 1')).toBe('/projects/p%201/agents/a1')
    expect(agentChatHref('a1', null)).toBe('/agents/a1')
  })
})

describe('samePageInProject', () => {
  it('troca só o id; fora das telas de projeto é null', () => {
    expect(samePageInProject('/projects/p1/agents/a1', 'p 2')).toBe(
      '/projects/p%202/agents/a1',
    )
    expect(samePageInProject('/projects/p1', 'p2')).toBe('/projects/p2')
    expect(samePageInProject('/agents/a1', 'p2')).toBeNull()
  })
})
