'use client'

import { useTranslations } from 'next-intl'

import { ChevronsUpDownIcon, LogOutIcon, SettingsIcon } from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useLogout } from '@/hooks/use-logout'
import { useSession } from '@/hooks/use-session'
import { Link, useRouter } from '@/i18n/navigation'

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const letters = parts.length > 1 ? [parts[0], parts.at(-1)] : parts
  return letters.map((part) => part?.charAt(0).toUpperCase() ?? '').join('')
}

/** Rodapé da barra lateral: nome e e-mail (`/me`), Configurações e Sair. */
export function UserMenu({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('shell.user')
  const router = useRouter()
  const session = useSession()
  const logout = useLogout()
  const user = session.data?.user

  const signOut = () =>
    logout.mutate(undefined, { onSettled: () => router.replace('/login') })

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('menu')}
        className="flex w-full items-center gap-3 rounded-sm px-2 py-2 text-left outline-none hover:bg-tint-hover focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-fill-2 font-mono text-xs font-bold text-text"
        >
          {user ? initialsOf(user.name) : ''}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-base font-semibold text-text">
            {user?.name ?? t('loading')}
          </span>
          <span className="truncate text-xs text-text-muted">
            {user?.email ?? ''}
          </span>
        </span>
        <ChevronsUpDownIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-text-muted"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-60">
        {user ? (
          <DropdownMenuLabel className="truncate font-normal text-text-muted">
            {user.email}
          </DropdownMenuLabel>
        ) : null}
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link href="/configuracoes/perfil" onClick={onNavigate}>
              <SettingsIcon />
              {t('settings')}
            </Link>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={logout.isPending} onSelect={signOut}>
          <LogOutIcon />
          {logout.isPending ? t('loggingOut') : t('logout')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
