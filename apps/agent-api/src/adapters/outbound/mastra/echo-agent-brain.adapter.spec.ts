import { describe, expect, it } from 'vitest'

import { EchoAgentBrain } from './echo-agent-brain.adapter.js'

describe('EchoAgentBrain', () => {
  it('repete a mensagem recebida', async () => {
    await expect(new EchoAgentBrain().reply('oi')).resolves.toBe('Recebi: oi')
  })
})
