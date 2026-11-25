import { existsSync, readdirSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  agentIcon,
  agentIconFor,
  agentIcons,
  agentIconShape,
} from './agent-icons.ts'

const assets = new URL('../assets/agent-icons/', import.meta.url)

describe('ícones dos agentes', () => {
  it('tem 32 ícones: 16 rostos em dois esquemas', () => {
    expect(agentIcons).toHaveLength(32)
    expect(agentIcons.filter((i) => i.scheme === 'a')).toHaveLength(16)
  })

  it('todo ícone listado existe em assets, e só eles', () => {
    for (const icon of agentIcons) {
      expect(existsSync(new URL(icon.file, assets))).toBe(true)
    }
    expect(readdirSync(assets).filter((f) => f.endsWith('.svg'))).toHaveLength(
      32,
    )
  })

  it('monta o nome do arquivo com dois dígitos', () => {
    expect(agentIcon(7, 'b').file).toBe('agente-07-b.svg')
  })

  it('recusa rosto fora de 1–16', () => {
    expect(() => agentIcon(0, 'a')).toThrow(RangeError)
    expect(() => agentIcon(17, 'a')).toThrow(RangeError)
  })

  it('sorteia sempre o mesmo ícone para o mesmo agente', () => {
    expect(agentIconFor('agente-rook')).toEqual(agentIconFor('agente-rook'))
    expect(agentIcons).toContainEqual(agentIconFor('agente-nyx'))
  })

  it('escolhe a forma pelo tamanho', () => {
    expect(agentIconShape(16)).toBe('monogram')
    expect(agentIconShape(18)).toBe('circle')
    expect(agentIconShape(20)).toBe('circle')
    expect(agentIconShape(28)).toBe('circle')
    expect(agentIconShape(40)).toBe('ring')
    expect(agentIconShape(56)).toBe('ring')
    expect(agentIconShape(96)).toBe('square')
  })
})
