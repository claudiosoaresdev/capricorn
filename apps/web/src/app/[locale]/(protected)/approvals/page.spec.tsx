import { describe, expect, it, vi } from 'vitest'

import ApprovalsPage, { generateMetadata } from './page'

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `approvals.${key}`),
}))
vi.mock('./_components/approvals-view', () => ({ ApprovalsView: () => null }))

const params = Promise.resolve({ locale: 'pt-BR' })

describe('página Sua vez', () => {
  it('título da aba e a tela dos pedidos', async () => {
    await expect(generateMetadata({ params } as never)).resolves.toEqual({
      title: 'approvals.title',
    })
    const page = await ApprovalsPage({ params } as never)
    expect(page.type).toBeTypeOf('function')
  })
})
