import { BrandPanel } from '@/components/auth/brand-panel'
import { CapricornLogo } from '@/components/auth/capricorn-logo'
import { PublicToolbar } from '@/components/auth/public-toolbar'
import { PageTransition } from '@/components/page-transition'
import { pageLocale } from '@/i18n/page-locale'

/**
 * Shell de entrada (Paper): painel da marca à esquerda (≥ 1024px) e a coluna
 * de 380px centrada, sem cartão. Abaixo de 1024px só a coluna, com o logo.
 */
export default async function PublicLayout({
  children,
  params,
}: LayoutProps<'/[locale]'>) {
  await pageLocale(params)

  return (
    <div className="flex min-h-svh bg-background">
      <BrandPanel />
      <main className="relative flex flex-1 flex-col items-center justify-center px-4 pt-20 pb-12 sm:px-12 md:py-12">
        <PublicToolbar />
        <div className="flex w-full max-w-[380px] flex-col gap-10">
          <div className="flex items-center gap-3 md:hidden">
            <CapricornLogo className="h-7 w-[34px] shrink-0" />
            <span className="font-display text-base font-extrabold tracking-[0.04em] text-text">
              CAPRICORN
            </span>
          </div>
          <PageTransition>{children}</PageTransition>
        </div>
      </main>
    </div>
  )
}
