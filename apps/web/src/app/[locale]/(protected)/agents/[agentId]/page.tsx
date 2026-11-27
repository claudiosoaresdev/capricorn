import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { AgentProfileView } from './_components/agent-profile-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/agents/[agentId]'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'agentProfile' })
  return { title: t('title') }
}

/** Ficha do agente (Paper AGT-03); a empresa vem da sessão. */
export default async function AgentProfilePage({
  params,
}: PageProps<'/[locale]/agents/[agentId]'>) {
  await pageLocale(params)
  const { agentId } = await params
  return <AgentProfileView agentId={agentId} />
}
