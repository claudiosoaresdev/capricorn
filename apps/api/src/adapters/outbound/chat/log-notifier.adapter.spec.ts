import { describe, expect, it, vi } from 'vitest'

import { LogNotifier } from './log-notifier.adapter.js'

describe('LogNotifier', () => {
  it('escreve a mensagem com prefixo', async () => {
    const write = vi.fn()
    await new LogNotifier(write).notify('oi')
    expect(write).toHaveBeenCalledWith('[notify] oi')
  })
})
