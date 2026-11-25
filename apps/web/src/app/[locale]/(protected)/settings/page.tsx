import { redirect } from '@/i18n/navigation'
import { pageLocale } from '@/i18n/page-locale'

/** `/settings` abre a primeira seção. */
export default async function SettingsIndexPage({
  params,
}: PageProps<'/[locale]/settings'>) {
  const locale = await pageLocale(params)
  redirect({ href: '/settings/profile', locale })
}
