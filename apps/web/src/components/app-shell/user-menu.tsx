'use client'

import { useTranslations } from 'next-intl'

import { ChevronsUpDownIcon, LogOutIcon, SettingsIcon } from 'lucide-react'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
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
import { initialsOf } from '@/lib/initials'

/** Rodapé da barra lateral: nome e e-mail (`/me`), Configurações e Sair. */
export function UserMenu({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('shell.user')
  const router = useRouter()
  const session = useSession()
  const logout = useLogout()
  const user = session.data?.user

  const signOut = () =>
    logout.mutate(undefined, { onSettled: () => router.replace('/sign-in') })

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          aria-label={t('menu')}
          className="h-auto w-full justify-start gap-3 px-2 py-2 text-left font-normal hover:bg-tint-hover aria-expanded:bg-tint-hover"
        >
          <Avatar
            aria-hidden="true"
            className="size-8 after:border-transparent"
          >
            <AvatarFallback className="bg-fill-2 font-mono text-xs font-bold text-text">
              {user ? initialsOf(user.name) : ''}
            </AvatarFallback>
          </Avatar>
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
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-60">
        {user ? (
          <DropdownMenuLabel className="truncate font-normal text-text-muted">
            {user.email}
          </DropdownMenuLabel>
        ) : null}
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link href="/settings/profile" onClick={onNavigate}>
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
