import { describe, expect, it, vi } from 'vitest'

import LimitsPage, { generateMetadata } from './page'

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `limits.${key}`),
}))
vi.mock('./_components/limits-view', () => ({ LimitsView: () => null }))

const params = Promise.resolve({ locale: 'pt-BR' })

describe('página Limites do mês', () => {
  it('título da aba e a tela dos limites', async () => {
    await expect(generateMetadata({ params } as never)).resolves.toEqual({
      title: 'limits.title',
    })
    const page = await LimitsPage({ params } as never)
    expect(page.type).toBeTypeOf('function')
  })
})
