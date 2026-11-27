import { describe, expect, it, vi } from 'vitest'

import HireAgentPage, { generateMetadata } from './page'

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `hire.${key}`),
}))
vi.mock('./_components/hire-view', () => ({ HireView: () => null }))

const params = Promise.resolve({ locale: 'pt-BR' })

describe('página Contratar agente', () => {
  it('título da aba e a tela da contratação', async () => {
    await expect(generateMetadata({ params } as never)).resolves.toEqual({
      title: 'hire.title',
    })
    const page = await HireAgentPage({ params } as never)
    expect(page.type).toBeTypeOf('function')
  })
})
