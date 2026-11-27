import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { ApprovalsView } from './_components/approvals-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/approvals'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'approvals' })
  return { title: t('title') }
}

/** Sua vez: os pedidos dos agentes que esperam alguém; a empresa vem da sessão. */
export default async function ApprovalsPage({
  params,
}: PageProps<'/[locale]/approvals'>) {
  await pageLocale(params)
  return <ApprovalsView />
}
