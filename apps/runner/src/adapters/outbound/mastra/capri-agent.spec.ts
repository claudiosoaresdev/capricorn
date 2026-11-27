import { describe, expect, it } from 'vitest'

import { scriptedModel, textStep } from '../../../testing/mock-model.js'
import {
  anthropicModel,
  CAPRI_INSTRUCTIONS,
  CAPRI_MODEL_ID,
  createCapriAgent,
} from './capri-agent.js'

describe('capri agent', () => {
  it('instructions set the Capri identity and the rules', () => {
    expect(CAPRI_INSTRUCTIONS).toContain('Capri')
    expect(CAPRI_INSTRUCTIONS).toContain('Diretoria')
    expect(CAPRI_INSTRUCTIONS).toContain('português do Brasil')
    expect(CAPRI_INSTRUCTIONS).toContain('claude_code')
    expect(CAPRI_INSTRUCTIONS).toContain('cite os arquivos')
    expect(CAPRI_INSTRUCTIONS).toContain('permissão')
  })

  it('anthropicModel builds the Sonnet model with the given key (no network)', () => {
    const model = anthropicModel('sk-ant-test')
    expect(CAPRI_MODEL_ID).toBe('claude-sonnet-5-5')
    expect(model.modelId).toBe('claude-sonnet-5-5')
    expect(model.provider).toContain('anthropic')
  })

  it('creates the agent with instructions, model and tools', async () => {
    const model = scriptedModel([textStep(['oi'])])
    const agent = createCapriAgent({ model, tools: {} })
    expect(agent.id).toBe('capri')
    expect(agent.name).toBe('Capri')
    expect(await agent.getInstructions()).toBe(CAPRI_INSTRUCTIONS)
  })
})
