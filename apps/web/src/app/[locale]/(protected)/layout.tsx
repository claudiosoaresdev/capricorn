import { AppShell } from '@/components/app-shell/app-shell'
import { SessionGate } from '@/components/session-gate'
import { pageLocale } from '@/i18n/page-locale'

/**
 * Área logada: o `SessionGate` confere a sessão no navegador (refresh pelo
 * cookie httpOnly da API + `GET /me`) e manda ao login sem ela.
 */
export default async function ProtectedLayout({
  children,
  params,
}: LayoutProps<'/[locale]'>) {
  await pageLocale(params)
  return (
    <SessionGate>
      <AppShell>{children}</AppShell>
    </SessionGate>
  )
}
