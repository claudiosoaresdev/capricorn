'use client'

import { LocaleSwitcher } from '@/components/locale-switcher'
import { ThemeToggle } from '@/components/theme-toggle'
import { usePathname } from '@/i18n/navigation'

/** Rotas de entrada sem os seletores de tema e idioma no canto. */
const WITHOUT_TOOLBAR = new Set(['/sign-in'])

/** Tema e idioma no canto das telas públicas (menos no "Entrar"). */
export function PublicToolbar() {
  const pathname = usePathname()
  if (WITHOUT_TOOLBAR.has(pathname)) return null

  return (
    <div className="absolute top-4 right-4 flex gap-2">
      <ThemeToggle />
      <LocaleSwitcher />
    </div>
  )
}
