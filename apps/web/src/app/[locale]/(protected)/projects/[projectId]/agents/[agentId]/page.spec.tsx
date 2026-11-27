import { describe, expect, it, vi } from 'vitest'

import AgentChatPage, { generateMetadata } from './page'

vi.mock('next-intl/server', () => ({
  setRequestLocale: vi.fn(),
  getTranslations: vi.fn(async () => (key: string) => `chat.${key}`),
}))
vi.mock('./_components/project-agent-chat', () => ({
  ProjectAgentChat: () => null,
}))

const params = Promise.resolve({
  locale: 'pt-BR',
  projectId: 'p1',
  agentId: 'a1',
})

describe('página Conversa com agente', () => {
  it('título da aba e o chat do agente contratado (sem nome fixo)', async () => {
    await expect(generateMetadata({ params } as never)).resolves.toEqual({
      title: 'chat.pageTitle',
    })
    const page = await AgentChatPage({ params } as never)
    expect(page.props).toEqual({ projectId: 'p1', agentId: 'a1' })
  })
})
