import { describe, expect, it, vi } from 'vitest'

import { testEnv } from '../testing/env.js'
import { FakeCodeExecutor } from '../testing/fakes.js'
import { createContainer } from './container.js'
import { loadConfig } from './env.js'

describe('createContainer', () => {
  it('liga os adapters padrão e notifica pelo log', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
    const container = createContainer(loadConfig(testEnv()), {
      executor: new FakeCodeExecutor(),
    })

    const task = await container.delegateCodeTask.execute({
      prompt: 'x',
      allowedTools: ['Read'],
    })
    const reply = await container.handleMessage.execute({ text: 'oi' })

    expect(task.status).toBe('completed')
    expect(reply).toBe('Recebi: oi')
    expect(write).toHaveBeenCalledWith(expect.stringContaining('[notify]'))
  })

  it('cria o executor real do Claude Code quando não há override', () => {
    const container = createContainer(
      loadConfig(testEnv({ CLAUDE_BIN: 'meu-claude' })),
    )
    expect(container.approveAction).toBeDefined()
  })
})
