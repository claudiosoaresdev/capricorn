'use client'

import { type ReactNode, useState } from 'react'
import { useTranslations } from 'next-intl'

import { MenuIcon } from 'lucide-react'

import { CapricornLogo } from '@/components/auth/capricorn-logo'
import { LocaleSwitcher } from '@/components/locale-switcher'
import { PageTransition } from '@/components/page-transition'
import { ThemeToggle } from '@/components/theme-toggle'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'

import { AppSidebar } from './app-sidebar'

/**
 * Casca da área logada: barra lateral de 280px (≥ 1024px, `md` dos tokens)
 * ou gaveta abaixo disso; barra do topo com tema e idioma, e o conteúdo da
 * rota.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const t = useTranslations('shell')
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="flex min-h-svh bg-background">
      <aside className="sticky top-0 hidden h-svh w-[280px] shrink-0 border-r border-border bg-fill-1 md:flex">
        <AppSidebar />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-background px-4 sm:px-6">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden"
                aria-label={t('openSidebar')}
              >
                <MenuIcon />
              </Button>
            </SheetTrigger>
            <SheetContent
              side="left"
              showCloseButton={false}
              aria-describedby={undefined}
              className="w-[280px] max-w-[85vw] gap-0 border-border bg-fill-1 p-0"
            >
              <SheetHeader className="sr-only">
                <SheetTitle>{t('nav.label')}</SheetTitle>
              </SheetHeader>
              <AppSidebar onNavigate={() => setMenuOpen(false)} />
            </SheetContent>
          </Sheet>
          <span className="flex items-center gap-2 md:hidden">
            <CapricornLogo className="h-5 w-6 shrink-0" />
            <span className="font-display text-sm font-extrabold tracking-[0.04em] text-text">
              CAPRICORN
            </span>
          </span>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <LocaleSwitcher />
          </div>
        </header>
        <main className="flex flex-1 flex-col">
          <PageTransition className="flex flex-1 flex-col">
            {children}
          </PageTransition>
        </main>
      </div>
    </div>
  )
}
