import { pageLocale } from '@/i18n/page-locale'

import { SettingsNav } from './_components/settings-nav'

/**
 * Configurações (Paper: janela com a coluna CONTA à esquerda). Abaixo de 1024px (md) a
 * navegação vira uma linha de abas acima do conteúdo.
 */
export default async function SettingsLayout({
  children,
  params,
}: LayoutProps<'/[locale]/configuracoes'>) {
  await pageLocale(params)

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-8 md:flex-row md:gap-10 md:py-10">
      <SettingsNav />
      <div className="@container min-w-0 flex-1">{children}</div>
    </div>
  )
}
