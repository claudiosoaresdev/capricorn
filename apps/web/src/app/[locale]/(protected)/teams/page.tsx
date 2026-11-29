import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { TeamsView } from './_components/teams-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/teams'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'teams' })
  return { title: t('title') }
}

/** Equipes e squads: organograma e o painel do squad (`?squad=<id>`). */
export default async function TeamsPage({
  params,
}: PageProps<'/[locale]/teams'>) {
  await pageLocale(params)
  return <TeamsView />
}
