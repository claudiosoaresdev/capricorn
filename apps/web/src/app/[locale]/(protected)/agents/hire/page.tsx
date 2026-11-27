import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { HireView } from './_components/hire-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/agents/hire'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'hire' })
  return { title: t('title') }
}

/** Contratar agente (Função → Conhecer → Squad); a empresa vem da sessão. */
export default async function HireAgentPage({
  params,
}: PageProps<'/[locale]/agents/hire'>) {
  await pageLocale(params)
  return <HireView />
}
