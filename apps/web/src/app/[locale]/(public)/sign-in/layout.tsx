import { pageLocale } from '@/i18n/page-locale'

import { RedirectIfSignedIn } from './_components/redirect-if-signed-in'

/** Telas de entrada: quem já tem sessão vai para o início. */
export default async function LoginLayout({
  children,
  params,
}: LayoutProps<'/[locale]/sign-in'>) {
  await pageLocale(params)
  return (
    <>
      <RedirectIfSignedIn />
      {children}
    </>
  )
}
