'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { CirclePause, Lock, TriangleAlert } from 'lucide-react'

import { LoadError } from '@/components/load-error'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useSpending } from '@/hooks/use-spending'
import type { SpendingView } from '@/lib/api/types'
import { percentOf, useMoney, useMonthName } from '@/lib/spending/limits-format'

import { CompanyLimitCard } from './company-limit-card'
import { EditLimitDialog, type LimitTarget } from './edit-limit-dialog'
import { SpendingBreakdown } from './spending-breakdown'
import { SquadLimitsTable } from './squad-limits-table'

/**
 * Limites do mês (Paper "Limites · Visão geral · Padrão"): topo com o mês e
 * quando renova, a faixa de aviso (80% da empresa ou alguém em 100%), o
 * cartão da empresa, a tabela dos squads e, à direita, "Para onde foi".
 * Só Dono e Admin editam (Membro vê "Só Dono ou Admin mudam limites").
 */
export function LimitsView() {
  const t = useTranslations('limits')
  const monthName = useMonthName()
  const { company } = useCurrentCompany()
  const canEdit = useCompanyPermissions(company)?.editLimits ?? false
  const spending = useSpending(company?.companyId)
  const [editing, setEditing] = useState<LimitTarget | null>(null)

  if (spending.isError) {
    return (
      <div className="p-6">
        <LoadError
          message={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void spending.refetch()}
        />
      </div>
    )
  }
  if (!company || !spending.data) {
    return (
      <p
        role="status"
        className="flex items-center gap-2 p-6 text-sm text-text-muted"
      >
        <Spinner aria-hidden="true" />
        {t('loading')}
      </p>
    )
  }

  const view = spending.data
  const hasCompanyLimit = view.company.limitUsd !== null

  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <section className="flex min-w-0 flex-1 flex-col bg-surface lg:border-r lg:border-border">
        <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-2.5 border-b border-divider px-6 py-2">
          <h1 className="font-display text-lg leading-lg font-bold text-text">
            {t('title')}
          </h1>
          <span className="font-mono text-2xs leading-2xs text-text-muted">
            {t('renews', {
              month: monthName(view.month.label),
              days: view.month.daysLeft,
            })}
          </span>
          {canEdit ? (
            <Button
              variant="outline"
              onClick={() => setEditing({ squadId: null })}
              className="ml-auto h-8 bg-surface px-3 text-sm font-semibold text-text"
            >
              {hasCompanyLimit ? t('editCompany') : t('defineCompany')}
            </Button>
          ) : (
            <Badge
              variant="muted"
              shape="pill"
              className="ml-auto h-7 gap-1.5 bg-fill-1 px-2.5 text-xs leading-xs"
            >
              <Lock aria-hidden="true" strokeWidth={1.4} />
              {t('readOnly')}
            </Badge>
          )}
        </div>

        <div
          className={cn(
            'flex flex-col gap-6 p-6',
            spendingBanner(view) && 'gap-5',
          )}
        >
          <LimitBanner view={view} canEdit={canEdit} onEdit={setEditing} />
          <CompanyLimitCard
            view={view}
            canEdit={canEdit}
            onEdit={() => setEditing({ squadId: null })}
          />
          <SquadLimitsTable
            squads={view.squads}
            canEdit={canEdit}
            onEdit={(squadId) => setEditing({ squadId })}
          />
        </div>
      </section>

      <SpendingBreakdown view={view} />

      <EditLimitDialog
        companyId={company.companyId}
        view={view}
        target={editing}
        onClose={() => setEditing(null)}
      />
    </div>
  )
}

type Banner =
  | { kind: 'companyExhausted' }
  | { kind: 'squadExhausted'; squad: SpendingView['squads'][number] }
  | { kind: 'companyWarning' }

/**
 * A faixa do topo: alguém em 100% ganha (a empresa antes do squad); sem
 * isso, a empresa em 80%. Squad em 80% fica só com a etiqueta na tabela.
 */
function spendingBanner(view: SpendingView): Banner | null {
  if (view.company.state === 'exhausted') return { kind: 'companyExhausted' }
  const squad = view.squads.find((s) => s.state === 'exhausted')
  if (squad) return { kind: 'squadExhausted', squad }
  if (view.company.state === 'warning') return { kind: 'companyWarning' }
  return null
}

/**
 * Paper "Faixa · Atenção 80%" (warn-bg, **Aumentar limite** com contorno) e
 * "Faixa · Sem crédito" (danger-bg com borda danger, **Aumentar limite**
 * principal). Membro vê a faixa sem o botão.
 */
function LimitBanner({
  view,
  canEdit,
  onEdit,
}: {
  view: SpendingView
  canEdit: boolean
  onEdit: (target: LimitTarget) => void
}) {
  const t = useTranslations('limits')
  const money = useMoney()
  const banner = spendingBanner(view)
  if (!banner) return null

  const warning = banner.kind === 'companyWarning'
  const target: LimitTarget =
    banner.kind === 'squadExhausted'
      ? { squadId: banner.squad.id }
      : { squadId: null }
  const Icon = warning ? TriangleAlert : CirclePause
  // só há aviso de 80% da empresa com limite
  const limit = view.company.limitUsd as number
  let title: string
  let description: string[]
  if (banner.kind === 'companyWarning') {
    title = t('alert.warningTitle', {
      percent: percentOf(view.company.spentUsd, limit),
    })
    description = [t('alert.warningDescription', { limit: money.usd(limit) })]
  } else if (banner.kind === 'companyExhausted') {
    title = t('alert.exhaustedTitle')
    description = [t('alert.companyStopped'), t('alert.companyHint')]
  } else {
    title = t('alert.exhaustedTitle')
    description = [
      t('alert.squadStopped', { squad: banner.squad.name }),
      t('alert.squadHint'),
    ]
  }

  return (
    <Alert
      variant={warning ? 'warning' : 'destructive'}
      className={cn(
        'flex items-center gap-3 rounded-sm px-3.5 py-3 *:[svg]:translate-y-0',
        !warning && 'border-danger',
      )}
    >
      <Icon
        aria-hidden="true"
        strokeWidth={1.4}
        className={warning ? 'text-warn-text' : 'text-danger-text'}
      />
      <div className="flex flex-1 flex-col gap-0.5">
        <AlertTitle className="text-sm leading-base font-semibold">
          {title}
        </AlertTitle>
        <AlertDescription className="text-xs leading-xs">
          {description.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </AlertDescription>
      </div>
      {canEdit ? (
        <Button
          variant={warning ? 'outline' : 'default'}
          onClick={() => onEdit(target)}
          className={cn(
            'h-7.5 shrink-0 px-3 text-xs font-semibold',
            warning && 'bg-surface text-text',
          )}
        >
          {t('increase')}
        </Button>
      ) : null}
    </Alert>
  )
}
