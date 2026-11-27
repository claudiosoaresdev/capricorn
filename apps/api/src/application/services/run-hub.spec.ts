import { describe, expect, it, vi } from 'vitest'

import type { CloudCommand, RunnerEvent } from '@capricorn/agents'

import { RunHub } from './run-hub.js'

const delta = (runId: string, seq: number): RunnerEvent => ({
  id: `ev-${runId}-${seq}`,
  type: 'run.delta',
  payload: { type: 'run.delta', runId, seq, text: 'oi' },
})

const cancel: CloudCommand = {
  id: 'cmd-1',
  type: 'run.cancel',
  payload: { type: 'run.cancel', runId: 'run-1' },
}

describe('RunHub', () => {
  it('entrega os eventos só a quem assina a execução, até cancelar a assinatura', () => {
    const hub = new RunHub()
    const first = vi.fn()
    const other = vi.fn()
    const unsubscribe = hub.subscribe('run-1', first)
    hub.subscribe('run-2', other)

    hub.publish('run-1', delta('run-1', 1))
    unsubscribe()
    hub.publish('run-1', delta('run-1', 2))
    hub.publish('run-3', delta('run-3', 1))

    expect(first).toHaveBeenCalledExactlyOnceWith(delta('run-1', 1))
    expect(other).not.toHaveBeenCalled()
  })

  it('cancelar uma assinatura mantém as outras da mesma execução', () => {
    const hub = new RunHub()
    const stays = vi.fn()
    const leaves = hub.subscribe('run-1', vi.fn())
    hub.subscribe('run-1', stays)

    leaves()
    hub.publish('run-1', delta('run-1', 1))

    expect(stays).toHaveBeenCalledOnce()
  })

  it('um assinante que quebra não impede os outros', () => {
    const hub = new RunHub()
    const ok = vi.fn()
    hub.subscribe('run-1', () => {
      throw new Error('conexão SSE fechada')
    })
    hub.subscribe('run-1', ok)

    hub.publish('run-1', delta('run-1', 1))

    expect(ok).toHaveBeenCalledOnce()
  })

  it('runner online recebe o comando; offline devolve false', () => {
    const hub = new RunHub()
    const send = vi.fn()

    expect(hub.isOnline('runner-1')).toBe(false)
    expect(hub.send('runner-1', cancel)).toBe(false)

    const detach = hub.attach('runner-1', { send })
    expect(hub.isOnline('runner-1')).toBe(true)
    expect(hub.send('runner-1', cancel)).toBe(true)
    expect(send).toHaveBeenCalledExactlyOnceWith(cancel)

    detach()
    expect(hub.isOnline('runner-1')).toBe(false)
    expect(hub.send('runner-1', cancel)).toBe(false)
  })

  it('conexão nova do mesmo runner substitui a antiga; fechar a antiga não derruba a nova', () => {
    const hub = new RunHub()
    const old = vi.fn()
    const fresh = vi.fn()
    const detachOld = hub.attach('runner-1', { send: old })
    hub.attach('runner-1', { send: fresh })

    detachOld()
    hub.send('runner-1', cancel)

    expect(hub.isOnline('runner-1')).toBe(true)
    expect(old).not.toHaveBeenCalled()
    expect(fresh).toHaveBeenCalledOnce()
  })

  it('send que falha no socket devolve false', () => {
    const hub = new RunHub()
    hub.attach('runner-1', {
      send: () => {
        throw new Error('socket fechado')
      },
    })

    expect(hub.send('runner-1', cancel)).toBe(false)
  })
})
