'use client'

import { useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'

import { cn } from 'cn'
import { CheckIcon, LockIcon } from 'lucide-react'
import { toast } from 'sonner'

import { AGENT_ACTIONS, RANK_ORDER, RANKS } from '@capricorn/authz'

import { AgentFace } from '@/components/agent-face'
import { RANK_TEXT } from '@/components/agent-rank'
import { LoadError } from '@/components/load-error'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useCurrentProject } from '@/hooks/use-current-project'
import { useProjectPermissions } from '@/hooks/use-project-permissions'
import { useProjects } from '@/hooks/use-projects'
import { useRevokeException } from '@/hooks/use-revoke-exception'
import { errorMessageKey } from '@/lib/api/errors'
import type {
  AgentRank,
  MatrixAction,
  MatrixDecision,
  MatrixRank,
  PermissionExceptionItem,
} from '@/lib/api/types'

import { SettingsHeader } from '../../../../_components/settings-header'

const lowerRank = (rank: MatrixRank) => rank.toLowerCase() as AgentRank
const upper = <T extends string>(value: T) =>
  value.toUpperCase() as Uppercase<T>

/** Marca da célula (Paper): caixa marcada, "Pede" ou "—". Só leitura. */
function CellMark({
  value,
  muted,
}: {
  value: MatrixDecision
  /** Membro: a caixa fica cinza (não muda nada). */
  muted: boolean
}) {
  const t = useTranslations('company.permissions.cell')
  if (value === 'allow') {
    return (
      <span
        aria-hidden="true"
        className={cn(
          'mx-auto flex size-4 items-center justify-center rounded-[3px] text-on-primary',
          muted ? 'bg-text-muted' : 'bg-primary',
        )}
      >
        <CheckIcon className="size-2.5" strokeWidth={3.5} />
      </span>
    )
  }
  if (value === 'ask') {
    return (
      <Badge
        aria-hidden="true"
        shape="tag"
        className="h-5 bg-primary-bg px-[7px] text-xs font-semibold text-primary-text"
      >
        {t('ask')}
      </Badge>
    )
  }
  return (
    <span aria-hidden="true" className="text-sm text-text-muted">
      —
    </span>
  )
}

function ExceptionRow({
  item,
  onRevoke,
  revoking,
}: {
  item: PermissionExceptionItem
  /** Sem ele (Membro ou exceção que caiu), não há "Revogar". */
  onRevoke?: () => void
  revoking: boolean
}) {
  const t = useTranslations('company.permissions')
  const format = useFormatter()
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { day: '2-digit', month: '2-digit' })

  const fallen = item.reason !== null
  const agent = item.agentName
  const rank = t(`ranks.${lowerRank(item.agentRank)}`)
  const action = t(`exceptions.verbs.${item.action}`)

  let detail: string
  if (item.reason === 'manual') {
    detail = t('exceptions.revoked', { date: day(item.revokedAt as string) })
  } else if (item.reason === 'rank_dropped') {
    detail = item.revokedAt
      ? t('exceptions.dropped', { date: day(item.revokedAt), agent, rank })
      : t('exceptions.droppedNoDate', { agent, rank })
  } else {
    detail = t('exceptions.grantedBy', {
      person: item.grantedByName,
      date: day(item.createdAt),
      agent,
    })
  }

  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-md border px-3.5 py-2.5',
        fallen ? 'border-dashed border-border-hover' : 'border-border',
      )}
    >
      <AgentFace
        agentId={item.agentId}
        name={agent}
        className={cn('size-6', fallen && 'opacity-45')}
      />
      <div className="flex min-w-0 grow flex-col gap-px">
        <span
          className={cn(
            'text-sm font-semibold',
            fallen ? 'text-text-muted' : 'text-text',
          )}
        >
          {t(fallen ? 'exceptions.fallenTitle' : 'exceptions.active', {
            agent,
            rank,
            action,
          })}
        </span>
        <span className="text-xs text-text-muted">{detail}</span>
      </div>
      {fallen ? (
        <Badge
          variant="muted"
          shape="tag"
          className="h-[22px] px-[7px] text-xs"
        >
          {t(
            item.reason === 'manual'
              ? 'exceptions.revokedBadge'
              : 'exceptions.droppedBadge',
          )}
        </Badge>
      ) : onRevoke ? (
        <Button
          variant="ghost"
          size="sm"
          className="text-sm text-text"
          aria-label={t('exceptions.revokeLabel', { agent, action })}
          disabled={revoking}
          onClick={onRevoke}
        >
          {t('exceptions.revoke')}
        </Button>
      ) : null}
    </li>
  )
}

function PermissionsBody({
  companyId,
  projectId,
  canRevoke,
}: {
  companyId: string
  projectId: string
  canRevoke: boolean
}) {
  const t = useTranslations('company.permissions')
  const tCommon = useTranslations('common')
  const permissions = useProjectPermissions(companyId, projectId)
  const revoke = useRevokeException(companyId, projectId)

  if (permissions.isPending) {
    return <Skeleton className="h-64 w-full" />
  }
  if (permissions.isError) {
    return (
      <LoadError
        message={t('loadError')}
        retryLabel={t('retry')}
        onRetry={() => void permissions.refetch()}
      />
    )
  }

  const { matrix, exceptions, fallen } = permissions.data
  const onRevoke = (exceptionId: string) =>
    revoke.mutate(exceptionId, {
      onError: (error) => {
        toast.error(tCommon(errorMessageKey(error)))
      },
    })

  return (
    <>
      <Table variant="outline" className="min-w-[600px]">
        <TableCaption className="sr-only">{t('caption')}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead
              scope="col"
              className="sticky left-0 h-9 w-[168px] bg-fill-1 px-3 font-mono text-2xs font-normal tracking-caps uppercase"
            >
              {t('rank')}
            </TableHead>
            {AGENT_ACTIONS.map((action) => (
              <TableHead
                key={action}
                scope="col"
                className="h-9 w-[82px] px-0 text-center text-xs font-semibold"
              >
                {t(`actions.${action}`)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {RANKS.map((rank) => (
            <TableRow key={rank}>
              <TableHead
                scope="row"
                className="sticky left-0 h-11 bg-surface px-3 py-0"
              >
                <span
                  className={cn(
                    'flex items-center gap-2 text-sm font-semibold',
                    RANK_TEXT[rank],
                  )}
                >
                  <span aria-hidden="true" className="font-mono text-2xs">
                    {'▮'.repeat(RANK_ORDER[rank] + 1)}
                  </span>
                  {t(`ranks.${rank}`)}
                </span>
              </TableHead>
              {AGENT_ACTIONS.map((action) => {
                const value = matrix[upper(rank)][upper(action) as MatrixAction]
                return (
                  <TableCell
                    key={action}
                    aria-label={t(`cell.${value}`)}
                    className="h-11 px-0 py-0 text-center"
                  >
                    <CellMark value={value} muted={!canRevoke} />
                  </TableCell>
                )
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <section
        aria-labelledby="permission-exceptions"
        className="flex flex-col gap-2"
      >
        <h2
          id="permission-exceptions"
          className="font-mono text-2xs tracking-caps text-text-muted uppercase"
        >
          {t('exceptions.title', {
            count: exceptions.length + fallen.length,
          })}
        </h2>
        {exceptions.length + fallen.length === 0 ? (
          <p className="text-sm text-text-muted">{t('exceptions.empty')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {exceptions.map((item) => (
              <ExceptionRow
                key={item.id}
                item={item}
                onRevoke={canRevoke ? () => onRevoke(item.id) : undefined}
                revoking={revoke.isPending && revoke.variables === item.id}
              />
            ))}
            {fallen.map((item) => (
              <ExceptionRow key={item.id} item={item} revoking={false} />
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

/**
 * Configurações › {empresa} › Permissões dos agentes (Paper "Permissões dos
 * agentes · Matriz"): a matriz de um projeto (o padrão de cada rank menos o
 * que o projeto tirou; acima do rank vira "Pede"), só leitura, e as exceções
 * "Sempre para" com "Revogar" (Dono/Admin). O seletor começa no projeto atual.
 */
export function AgentPermissionsView({ companyId }: { companyId: string }) {
  const t = useTranslations('company.permissions')
  const { company } = useCurrentCompany()
  const can = useCompanyPermissions(company)
  const projects = useProjects(companyId)
  const current = useCurrentProject()
  const [chosen, setChosen] = useState<string>()
  const projectId = chosen ?? current.project?.id
  const list = projects.data ?? []
  const canRevoke = can?.revokeException ?? false

  const selector =
    list.length > 0 && projectId ? (
      <NativeSelect
        size="sm"
        aria-label={t('project')}
        value={projectId}
        onChange={(event) => setChosen(event.target.value)}
        className="[&_select]:h-7 [&_select]:border-0 [&_select]:bg-fill-2 [&_select]:pl-2.5 [&_select]:font-mono [&_select]:text-2xs [&_select]:text-text"
      >
        {list.map((project) => (
          <NativeSelectOption key={project.id} value={project.id}>
            {project.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    ) : null

  let body
  if (current.isPending) {
    body = <Skeleton className="h-64 w-full" />
  } else if (!projectId) {
    body = <p className="text-sm text-text-muted">{t('noProject')}</p>
  } else {
    body = (
      <PermissionsBody
        companyId={companyId}
        projectId={projectId}
        canRevoke={canRevoke}
      />
    )
  }

  return (
    <section className="flex flex-col gap-[18px]">
      <SettingsHeader
        title={t('title')}
        description={t('description')}
        actions={selector}
      />

      {can && !canRevoke ? (
        <p
          role="note"
          className="flex items-center gap-2.5 rounded-sm bg-fill-1 px-3.5 py-2.5 text-sm text-text-muted"
        >
          <LockIcon aria-hidden="true" className="size-4 shrink-0" />
          {t('memberNote')}
        </p>
      ) : null}

      {body}
    </section>
  )
}
