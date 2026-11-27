import { describe, expect, it } from 'vitest'

import { scriptedModel, textStep } from '../../../testing/mock-model.js'
import { CAPRI_INSTRUCTIONS, createCapriAgent } from './capri-agent.js'

describe('capri agent', () => {
  it('instructions set the Capri identity and the rules', () => {
    expect(CAPRI_INSTRUCTIONS).toContain('Capri')
    expect(CAPRI_INSTRUCTIONS).toContain('Diretoria')
    expect(CAPRI_INSTRUCTIONS).toContain('português do Brasil')
    expect(CAPRI_INSTRUCTIONS).toContain('claude_code')
    expect(CAPRI_INSTRUCTIONS).toContain('cite os arquivos')
    expect(CAPRI_INSTRUCTIONS).toContain('permissão')
  })

  it('creates the agent without Mastra instructions nor tools (the persona is the system prompt of Claude Code)', async () => {
    const model = scriptedModel([textStep(['oi'])])
    const agent = createCapriAgent({ model })
    expect(agent.id).toBe('capri')
    expect(agent.name).toBe('Capri')
    expect(await agent.getInstructions()).toBe('')
    expect(await agent.listTools()).toEqual({})
  })
})
