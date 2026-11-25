import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { ProfileView } from './_components/profile-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/configuracoes/perfil'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'settings.profile' })
  return { title: t('title') }
}

export default async function ProfilePage({
  params,
}: PageProps<'/[locale]/configuracoes/perfil'>) {
  await pageLocale(params)
  return <ProfileView />
}
