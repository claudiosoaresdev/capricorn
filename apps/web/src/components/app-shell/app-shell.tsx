'use client'

import { type CSSProperties, type ReactNode, useState } from 'react'
import { useTranslations } from 'next-intl'

import { CapricornLogo } from '@/components/auth/capricorn-logo'
import { LocaleSwitcher } from '@/components/locale-switcher'
import { OpenProjectDialog } from '@/components/open-project/open-project-dialog'
import { PageTransition } from '@/components/page-transition'
import { ThemeToggle } from '@/components/theme-toggle'
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'

import { AppSidebar } from './app-sidebar'

/** Largura do menu lateral no Paper (--container-sidebar). */
const sidebarWidth = { '--sidebar-width': '280px' } as CSSProperties

/**
 * Casca da área logada com o Sidebar do shadcn: barra fixa de 280px a partir
 * de 1024px (`md` dos tokens) e gaveta abaixo disso; ⌘B / Ctrl+B recolhe.
 * A barra do topo leva o gatilho, tema e idioma; abaixo, o conteúdo da rota.
 * "Abrir pasta" no seletor de projeto abre a janela "Abrir projeto".
 */
export function AppShell({ children }: { children: ReactNode }) {
  const t = useTranslations('shell')
  const [openingProject, setOpeningProject] = useState(false)

  return (
    <SidebarProvider style={sidebarWidth}>
      <AppSidebar onOpenFolder={() => setOpeningProject(true)} />
      <SidebarInset className="min-w-0 bg-background">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-background px-4 sm:px-6">
          <SidebarTrigger label={t('openSidebar')} className="-ml-1" />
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
        <div className="flex flex-1 flex-col">
          <PageTransition className="flex flex-1 flex-col">
            {children}
          </PageTransition>
        </div>
      </SidebarInset>
      <OpenProjectDialog
        open={openingProject}
        onOpenChange={setOpeningProject}
      />
    </SidebarProvider>
  )
}
