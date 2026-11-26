'use client'

import { useTranslations } from 'next-intl'

import { ChevronsUpDownIcon, LogOutIcon, SettingsIcon } from 'lucide-react'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { useLogout } from '@/hooks/use-logout'
import { useSession } from '@/hooks/use-session'
import { Link, useRouter } from '@/i18n/navigation'
import { initialsOf } from '@/lib/initials'

/**
 * Rodapé da barra lateral: nome e e-mail (`/me`), Configurações e Sair. No
 * padrão "nav user" do shadcn (`SidebarMenuButton` abrindo o menu).
 */
export function UserMenu({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('shell.user')
  const router = useRouter()
  const session = useSession()
  const logout = useLogout()
  const user = session.data?.user

  const signOut = () =>
    logout.mutate(undefined, { onSettled: () => router.replace('/sign-in') })

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              aria-label={t('menu')}
              className="h-auto gap-3 rounded-sm border border-transparent hover:bg-tint-hover active:bg-tint-hover aria-expanded:bg-tint-hover data-open:hover:bg-tint-hover"
            >
              <Avatar variant="initials" aria-hidden="true">
                <AvatarFallback>
                  {user ? initialsOf(user.name) : ''}
                </AvatarFallback>
              </Avatar>
              <span className="grid min-w-0 flex-1">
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
            </SidebarMenuButton>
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
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
