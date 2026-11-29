import { describe, expect, it, vi } from 'vitest'

import FeedPage, { generateMetadata } from './page'

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `feed.${key}`),
}))
vi.mock('./_components/feed-view', () => ({ FeedView: () => null }))

const params = Promise.resolve({ locale: 'pt-BR', projectId: 'p1' })

describe('página Feed do projeto', () => {
  it('título da aba e o feed do projeto da URL', async () => {
    await expect(generateMetadata({ params } as never)).resolves.toEqual({
      title: 'feed.pageTitle',
    })
    const page = await FeedPage({ params } as never)
    expect(page.props).toEqual({ projectId: 'p1' })
  })
})
