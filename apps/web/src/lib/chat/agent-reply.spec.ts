import { describe, expect, it } from 'vitest'

import type { ChatMessage } from '@/lib/api/types'

import {
  CLAUDE_LOGIN_REQUIRED,
  describeReply,
  messageOutcome,
  toolLabel,
} from './agent-reply'

const agent = (text: string, status: ChatMessage['status']): ChatMessage => ({
  id: 'm2',
  role: 'agent',
  text,
  status,
  runId: 'r1',
  createdAt: '2026-11-27T18:20:00.000Z',
})

describe('describeReply', () => {
  it('pronta: o texto', () => {
    expect(describeReply({ status: 'completed', text: 'Oi' })).toEqual({
      kind: 'text',
      text: 'Oi',
    })
  })

  it('parada: o que já tinha chegado', () => {
    expect(describeReply({ status: 'cancelled', text: 'meio' })).toEqual({
      kind: 'stopped',
      text: 'meio',
    })
  })

  it('sem login no claude: o cartão de login', () => {
    expect(
      describeReply({
        status: 'failed',
        text: '',
        error: CLAUDE_LOGIN_REQUIRED,
      }),
    ).toEqual({ kind: 'login', text: '' })
  })

  it('outra falha: o erro do runner', () => {
    expect(
      describeReply({
        status: 'failed',
        text: 'a',
        error: 'Projeto não está neste computador',
      }),
    ).toEqual({
      kind: 'error',
      text: 'a',
      error: 'Projeto não está neste computador',
    })
  })
})

describe('messageOutcome', () => {
  it('mensagem pronta', () => {
    expect(messageOutcome(agent('Oi', 'done'))).toEqual({
      status: 'completed',
      text: 'Oi',
    })
  })

  it('falha sem o fim visto nesta sessão: o texto gravado é o erro', () => {
    expect(messageOutcome(agent(CLAUDE_LOGIN_REQUIRED, 'failed'))).toEqual({
      status: 'failed',
      text: '',
      error: CLAUDE_LOGIN_REQUIRED,
    })
  })

  it.each(['Execução cancelada.', 'Resposta cancelada'])(
    'texto de cancelamento (%s) vira parada sem texto',
    (text) => {
      expect(messageOutcome(agent(text, 'failed'))).toEqual({
        status: 'cancelled',
        text: '',
      })
    },
  )

  it('com o fim visto nesta sessão: status e erro dele', () => {
    expect(
      messageOutcome(agent('meio', 'failed'), {
        status: 'cancelled',
        tools: [],
      }),
    ).toEqual({ status: 'cancelled', text: 'meio', error: undefined })
    expect(
      messageOutcome(agent('Falhou', 'failed'), {
        status: 'failed',
        error: 'Falhou',
        tools: [],
      }),
    ).toEqual({ status: 'failed', text: '', error: 'Falhou' })
  })
})

describe('toolLabel', () => {
  it('separa o verbo do alvo', () => {
    expect(toolLabel('Lendo src/app.ts')).toEqual({
      verb: 'Lendo',
      target: 'src/app.ts',
    })
  })

  it('sem alvo: só o verbo', () => {
    expect(toolLabel('WebSearch')).toEqual({ verb: 'WebSearch', target: '' })
  })
})
