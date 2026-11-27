import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { LimitsView } from './_components/limits-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/limits'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'limits' })
  return { title: t('title') }
}

/** Limites do mês: gasto e limite da empresa e dos squads; a empresa vem da sessão. */
export default async function LimitsPage({
  params,
}: PageProps<'/[locale]/limits'>) {
  await pageLocale(params)
  return <LimitsView />
}
