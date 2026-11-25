import { describe, expect, it } from 'vitest'

import { invalidEnv } from './errors.ts'

describe('invalidEnv', () => {
  it('lista os nomes (sem repetir) e o motivo de cada problema', () => {
    expect(() =>
      invalidEnv([
        { message: 'url inválida', path: ['API_URL'] },
        { message: 'outro problema', path: [{ key: 'API_URL' }] },
        { message: 'vazio', path: ['APP_URL'] },
      ]),
    ).toThrow(
      [
        'Variáveis de ambiente inválidas: API_URL, APP_URL',
        '- API_URL: url inválida',
        '- API_URL: outro problema',
        '- APP_URL: vazio',
      ].join('\n'),
    )
  })

  it('aceita problema sem caminho', () => {
    expect(() => invalidEnv([{ message: 'geral' }])).toThrow('- : geral')
  })
})
