import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { FeedView } from './_components/feed-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/projects/[projectId]/feed'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'feed' })
  return { title: t('pageTitle') }
}

/**
 * Feed do projeto: as threads da Geral e das tarefas dos planos, com
 * `?thread=<id>` para abrir uma (padrão: a Geral).
 */
export default async function FeedPage({
  params,
}: PageProps<'/[locale]/projects/[projectId]/feed'>) {
  await pageLocale(params)
  const { projectId } = await params
  return <FeedView projectId={projectId} />
}
