import './build-app.js'

import { describe, expect, it } from 'vitest'
import { z } from 'zod'

describe('locale do Zod', () => {
  it('importar o app já deixa as mensagens padrão do Zod em pt-BR, sem chamar buildApp', () => {
    const result = z.string().safeParse(1)
    expect(result.error?.issues[0]?.message).toMatch(/^Entrada inválida/)
  })
})
