import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { AgentPermissionsView } from './_components/agent-permissions-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/configuracoes/empresas/[companyId]/permissoes'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'company.permissions' })
  return { title: t('title') }
}

export default async function AgentPermissionsPage({
  params,
}: PageProps<'/[locale]/configuracoes/empresas/[companyId]/permissoes'>) {
  await pageLocale(params)
  return <AgentPermissionsView />
}
