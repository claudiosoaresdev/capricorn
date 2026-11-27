import { describe, expect, it } from 'vitest'

import { CAPRI_BRIEF } from '../../../testing/agent-brief.js'
import { scriptedModel, textStep } from '../../../testing/mock-model.js'
import { createAgentFromBrief } from './agent-from-brief.js'

describe('createAgentFromBrief', () => {
  it('creates the agent of the brief without Mastra instructions nor tools (the persona is the system prompt of Claude Code)', async () => {
    const model = scriptedModel([textStep(['oi'])])
    const agent = createAgentFromBrief({
      brief: { ...CAPRI_BRIEF, agentId: 'a9', name: 'Iara' },
      model,
    })
    expect(agent.id).toBe('a9')
    expect(agent.name).toBe('Iara')
    expect(await agent.getInstructions()).toBe('')
    expect(await agent.listTools()).toEqual({})
  })
})
