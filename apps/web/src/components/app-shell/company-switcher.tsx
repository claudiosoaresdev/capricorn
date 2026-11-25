'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'

import {
  ChevronsUpDownIcon,
  PlusIcon,
  ShieldCheckIcon,
  UsersIcon,
} from 'lucide-react'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { Link, usePathname, useRouter } from '@/i18n/navigation'
import { companyHref, samePageInCompany } from '@/lib/company/paths'
import { useCompanyStore } from '@/stores/company-store'

/**
 * Seletor de empresa (Paper: cartão da empresa na barra lateral). Lista as
 * empresas do `/me`; escolher numa tela de empresa abre a mesma tela da
 * outra. A escolha fica guardada (zustand + localStorage) para a próxima vez.
 */
export function CompanySwitcher({ onNavigate }: { onNavigate?: () => void }) {
  const t = useTranslations('shell.company')
  const tRoles = useTranslations('company.roles')
  const { company, companies } = useCurrentCompany()
  const setLastCompanyId = useCompanyStore((state) => state.setLastCompanyId)
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    void useCompanyStore.persist.rehydrate()
  }, [])

  const choose = (companyId: string) => {
    const next =
      companyId !== company?.companyId
        ? samePageInCompany(pathname, companyId)
        : null
    if (next) {
      // a URL nova é que grava a escolha (useCurrentCompany); gravar aqui com
      // a URL ainda na empresa antiga fazia um vaivém no store
      router.push(next)
      onNavigate?.()
    } else {
      setLastCompanyId(companyId)
    }
  }

  const initial = (company?.name ?? '').charAt(0).toUpperCase()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          data-slot="company-switcher"
          aria-label={t('switch')}
          className="h-auto w-full justify-start gap-3 rounded-md bg-surface px-3 py-2.5 text-left font-normal hover:border-border-hover hover:bg-surface"
        >
          <Avatar
            aria-hidden="true"
            className="size-8 rounded-sm after:rounded-sm after:border-transparent"
          >
            <AvatarFallback className="rounded-sm bg-primary font-display text-sm font-bold text-on-primary">
              {initial || <PlusIcon className="size-4" />}
            </AvatarFallback>
          </Avatar>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-base font-semibold text-text">
              {company?.name ?? t('none')}
            </span>
            <span className="truncate text-xs text-text-muted">
              {company ? tRoles(company.role) : t('createFirst')}
            </span>
          </span>
          <ChevronsUpDownIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-text-muted"
          />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {company ? (
          <>
            <DropdownMenuLabel className="text-xs text-text-muted">
              {t('companies')}
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={company.companyId}
              onValueChange={choose}
            >
              {companies.map((item) => (
                <DropdownMenuRadioItem
                  key={item.companyId}
                  value={item.companyId}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{item.name}</span>
                    <span className="text-xs text-text-muted">
                      {tRoles(item.role)}
                    </span>
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem asChild>
                <Link
                  href={companyHref(company.companyId, 'people')}
                  onClick={onNavigate}
                >
                  <UsersIcon />
                  {t('people')}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link
                  href={companyHref(company.companyId, 'permissions')}
                  onClick={onNavigate}
                >
                  <ShieldCheckIcon />
                  {t('permissions')}
                </Link>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem asChild>
          <Link href="/companies/new" onClick={onNavigate}>
            <PlusIcon />
            {company ? t('create') : t('createFirst')}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
