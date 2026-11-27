import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { ProjectAgentChat } from './_components/project-agent-chat'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/projects/[projectId]/agents/[agentId]'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'chat' })
  return { title: t('pageTitle') }
}

/**
 * Chat com um agente; a empresa vem da sessão (a que tem o projeto) e o nome
 * e o rosto, da ficha do agente.
 */
export default async function AgentChatPage({
  params,
}: PageProps<'/[locale]/projects/[projectId]/agents/[agentId]'>) {
  await pageLocale(params)
  const { projectId, agentId } = await params
  return <ProjectAgentChat projectId={projectId} agentId={agentId} />
}
