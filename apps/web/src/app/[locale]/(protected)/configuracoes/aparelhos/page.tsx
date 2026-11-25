import { getTranslations } from 'next-intl/server'

import { serverEnv } from '@capricorn/env/web'

import { pageLocale } from '@/i18n/page-locale'

import { DevicesView } from './_components/devices-view'

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/configuracoes/aparelhos'>) {
  const locale = await pageLocale(params)
  const t = await getTranslations({ locale, namespace: 'settings.devices' })
  return { title: t('title') }
}

export default async function DevicesPage({
  params,
}: PageProps<'/[locale]/configuracoes/aparelhos'>) {
  await pageLocale(params)
  // lida na requisição (não no build): a URL pública da API vai no QR
  return <DevicesView pairingApiUrl={serverEnv().PUBLIC_API_URL} />
}
