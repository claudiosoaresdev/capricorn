import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { AgentChat } from './_components/agent-chat'

/**
 * Neste marco a empresa só tem a Capri (criada com a empresa) e a API ainda
 * não expõe os dados do agente; o nome entra fixo até a ficha do agente.
 */
const AGENT_NAME = 'Capri'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/projects/[projectId]/agents/[agentId]'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'chat' })
  return { title: t('title', { agent: AGENT_NAME }) }
}

/** Chat com um agente; a empresa vem da sessão (a que tem o projeto). */
export default async function AgentChatPage({
  params,
}: PageProps<'/[locale]/projects/[projectId]/agents/[agentId]'>) {
  await pageLocale(params)
  const { projectId, agentId } = await params
  return (
    <AgentChat projectId={projectId} agentId={agentId} agentName={AGENT_NAME} />
  )
}
