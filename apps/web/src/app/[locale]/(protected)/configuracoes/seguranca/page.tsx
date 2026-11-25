import { getTranslations } from 'next-intl/server'

import { pageLocale } from '@/i18n/page-locale'

import { SettingsHeader } from '../_components/settings-header'
import { ChangePasswordForm } from './_components/change-password-form'
import { TwoFactorSection } from './_components/two-factor-section'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/configuracoes/seguranca'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'settings.nav' })
  return { title: t('security') }
}

/** Configurações › Segurança: trocar senha e duas etapas. */
export default async function SecurityPage({
  params,
}: PageProps<'/[locale]/configuracoes/seguranca'>) {
  await pageLocale(params)
  const t = await getTranslations('settings.nav')

  return (
    <div className="flex flex-col gap-10">
      <SettingsHeader title={t('security')} />
      <ChangePasswordForm />
      <hr className="border-border" />
      <TwoFactorSection />
    </div>
  )
}
