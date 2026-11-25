import { redirect } from '@/i18n/navigation'
import { pageLocale } from '@/i18n/page-locale'

/** `/configuracoes` abre a primeira seção. */
export default async function SettingsIndexPage({
  params,
}: PageProps<'/[locale]/configuracoes'>) {
  const locale = await pageLocale(params)
  redirect({ href: '/configuracoes/perfil', locale })
}
