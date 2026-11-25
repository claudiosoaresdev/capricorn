import { describe, expect, it } from 'vitest'

import { FakeAgentBrain, RecordingNotifier } from '../../testing/fakes.js'
import { HandleMessage } from './handle-message.use-case.js'

describe('HandleMessage', () => {
  it('responde pelo cérebro e avisa o usuário no canal', async () => {
    const notifier = new RecordingNotifier()
    const useCase = new HandleMessage({ brain: new FakeAgentBrain(), notifier })

    await expect(useCase.execute({ text: 'oi' })).resolves.toBe('eco: oi')
    expect(notifier.messages).toEqual(['eco: oi'])
  })
})
