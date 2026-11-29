'use client'

import { useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'

import { useMutationState } from '@tanstack/react-query'
import { cn } from 'cn'
import { CheckIcon, LockIcon, PlusIcon } from 'lucide-react'
import { parseAsString, useQueryState } from 'nuqs'
import { toast } from 'sonner'

import { nextPermissionLevel } from '@capricorn/agents'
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useCurrentProject } from '@/hooks/use-current-project'
import { useProjectPermissions } from '@/hooks/use-project-permissions'
import { useProjects } from '@/hooks/use-projects'
import { useRevokeException } from '@/hooks/use-revoke-exception'
import {
  setPermissionCellMutationKey,
  useSetPermissionCell,
} from '@/hooks/use-set-permission-cell'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import type {
  AgentRank,
  EditableMatrixAction,
  MatrixAction,
  MatrixDecision,
  MatrixRank,
  PermissionExceptionItem,
  SetPermissionCellInput,
} from '@/lib/api/types'

import { SettingsHeader } from '../../../../_components/settings-header'
import {
  EDITABLE_ACTIONS,
  GrantExceptionDialog,
} from './grant-exception-dialog'

const lowerRank = (rank: MatrixRank) => rank.toLowerCase() as AgentRank
const upper = <T extends string>(value: T) =>
  value.toUpperCase() as Uppercase<T>
const lowerAction = (action: MatrixAction) =>
  action.toLowerCase() as Lowercase<MatrixAction>

const isEditable = (action: MatrixAction): action is EditableMatrixAction =>
  (EDITABLE_ACTIONS as readonly string[]).includes(action)

/**
 * Marca da célula (Paper): ✓ pode, ! pede na Sua vez, — não pode. Nas colunas
 * que seguem o rank (`locked`), a marca fica apagada.
 */
function CellMark({
  value,
  locked,
}: {
  value: MatrixDecision
  locked: boolean
}) {
  if (value === 'allow') {
    return (
      <span
        aria-hidden="true"
        className={cn(
          'mx-auto flex size-4 items-center justify-center rounded-[3px] text-on-primary',
          locked ? 'bg-text-disabled' : 'bg-primary',
        )}
      >
        <CheckIcon className="size-2.5" strokeWidth={3.5} />
      </span>
    )
  }
  if (value === 'ask') {
    return (
      <span
        aria-hidden="true"
        className={cn(
          'mx-auto flex size-4 items-center justify-center rounded-[3px] border-[1.5px] font-sans text-[11px] leading-3 font-bold',
          locked
            ? 'border-border-hover text-text-muted'
            : 'border-warn bg-warn-bg text-warn-text',
        )}
      >
        !
      </span>
    )
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'text-sm leading-sm',
        locked ? 'text-text-disabled' : 'text-text-muted',
      )}
    >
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
      rank: t(`ranks.${lowerRank(item.grantedAtRank)}`),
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

/** Célula clicável (Lê, Edita, Comandos, Push): cicla pode → pede → não pode. */
function EditableCell({
  companyId,
  projectId,
  rank,
  action,
  value,
}: {
  companyId: string
  projectId: string
  rank: AgentRank
  action: EditableMatrixAction
  value: MatrixDecision
}) {
  const t = useTranslations('company.permissions')
  const tCommon = useTranslations('common')
  const cell = { rank: upper(rank), action }
  const setCell = useSetPermissionCell(companyId, projectId, cell, (error) => {
    toast.error(
      errorCodeOf(error) === 'unknown'
        ? t('saveError')
        : tCommon(errorMessageKey(error)),
    )
  })
  const next = nextPermissionLevel(value)
  const names = {
    rank: t(`ranks.${rank}`),
    action: t(`actions.${lowerAction(action)}`),
    state: t(`states.${value}`),
    next: t(`states.${next}`),
  }
  return (
    <TableCell className="h-11 px-0 py-0 text-center">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            aria-label={t('cellLabel', names)}
            onClick={() => setCell.mutate({ ...cell, level: next })}
            className="mx-auto h-8 w-10 rounded-sm border border-transparent p-0 hover:border-border-hover hover:bg-tint-hover focus-visible:border-transparent focus-visible:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-focus)] focus-visible:ring-0 dark:hover:bg-tint-hover"
          >
            <CellMark value={value} locked={false} />
          </Button>
        </TooltipTrigger>
        <TooltipContent className="flex-col items-start gap-0.5 rounded-sm bg-text px-2.5 py-2 whitespace-nowrap shadow-[0_8px_20px_#16121C24] [&>svg]:hidden">
          <span className="text-xs font-semibold text-on-dark">
            {t('cellTooltip', names)}
          </span>
          <span className="text-xs text-text-disabled">
            {t('cellNext', names)}
          </span>
        </TooltipContent>
      </Tooltip>
    </TableCell>
  )
}

/** Célula só de leitura: Membro, ou as colunas que seguem o rank. */
function ReadCell({
  rank,
  action,
  value,
  locked,
}: {
  rank: AgentRank
  action: MatrixAction
  value: MatrixDecision
  locked: boolean
}) {
  const t = useTranslations('company.permissions')
  const names = {
    rank: t(`ranks.${rank}`),
    action: t(`actions.${lowerAction(action)}`),
    state: t(`states.${value}`),
  }
  let label: string
  if (action === 'HIRE') label = t('hireCellLabel', names)
  else if (locked) label = t('lockedCellLabel', names)
  else label = t('readCellLabel', names)
  return (
    <TableCell
      aria-label={label}
      title={label}
      className={cn('h-11 px-0 py-0 text-center', locked && 'bg-fill-1')}
    >
      <CellMark value={value} locked={locked} />
    </TableCell>
  )
}

function PermissionsBody({
  companyId,
  projectId,
  canRevoke,
  canEdit,
  canGrant,
}: {
  companyId: string
  projectId: string
  canRevoke: boolean
  canEdit: boolean
  canGrant: boolean
}) {
  const t = useTranslations('company.permissions')
  const tCommon = useTranslations('common')
  const permissions = useProjectPermissions(companyId, projectId)
  const revoke = useRevokeException(companyId, projectId)
  // o nível escolhido aparece na hora; se a gravação falhar, a célula volta
  const pending = useMutationState({
    filters: {
      mutationKey: setPermissionCellMutationKey(companyId, projectId),
      status: 'pending',
    },
    select: (mutation) => mutation.state.variables as SetPermissionCellInput,
  })
  const [granting, setGranting] = useState(false)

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
  const valueOf = (rank: MatrixRank, action: MatrixAction) =>
    [...pending]
      .reverse()
      .find((input) => input.rank === rank && input.action === action)?.level ??
    matrix[rank][action]

  return (
    <>
      <div className="flex flex-col gap-2.5">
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
              {AGENT_ACTIONS.map((action) => {
                const locked = !isEditable(upper(action) as MatrixAction)
                return (
                  <TableHead
                    key={action}
                    scope="col"
                    className={cn(
                      'h-9 w-[82px] px-0 text-center text-xs font-semibold',
                      locked ? 'bg-fill-2 text-text-muted' : 'text-text',
                    )}
                  >
                    <span className="inline-flex items-center gap-1">
                      {locked ? (
                        <LockIcon aria-hidden="true" className="size-2.5" />
                      ) : null}
                      {t(`actions.${action}`)}
                    </span>
                  </TableHead>
                )
              })}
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
                {AGENT_ACTIONS.map((lower) => {
                  const action = upper(lower) as MatrixAction
                  const value = valueOf(upper(rank), action)
                  return canEdit && isEditable(action) ? (
                    <EditableCell
                      key={action}
                      companyId={companyId}
                      projectId={projectId}
                      rank={rank}
                      action={action}
                      value={value}
                    />
                  ) : (
                    <ReadCell
                      key={action}
                      rank={rank}
                      action={action}
                      value={value}
                      locked={!isEditable(action)}
                    />
                  )
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="flex items-center gap-1.5 text-xs leading-xs text-text-muted">
          <LockIcon aria-hidden="true" className="size-3 shrink-0" />
          {t('lockedHint')}
        </p>
      </div>

      <section
        aria-labelledby="permission-exceptions"
        className="flex flex-col gap-2"
      >
        <div className="flex min-h-7 items-center justify-between gap-3">
          <h2
            id="permission-exceptions"
            className="font-mono text-2xs tracking-caps text-text-muted uppercase"
          >
            {t('exceptions.title', {
              count: exceptions.length + fallen.length,
            })}
          </h2>
          {canGrant ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setGranting(true)}
              className="h-7 gap-1.5 rounded-sm border-border bg-surface px-2.5 text-xs font-semibold text-text"
            >
              <PlusIcon aria-hidden="true" className="size-3" />
              {t('exceptions.grant')}
            </Button>
          ) : null}
        </div>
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

      {canGrant ? (
        <GrantExceptionDialog
          companyId={companyId}
          projectId={projectId}
          open={granting}
          onOpenChange={setGranting}
        />
      ) : null}
    </>
  )
}

/**
 * Configurações › {empresa} › Permissões dos agentes (Paper "Permissões dos
 * agentes · Editar"): a matriz de um projeto e as exceções "Sempre para".
 * Dono/Admin clicam nas células Lê/Edita/Comandos/Push (grava na hora), dão
 * e revogam exceções; Membro só vê. Merge, Planos e Contratar seguem o rank.
 * O projeto vem de `?projectId=` (o link do chat) ou é o projeto atual.
 */
export function AgentPermissionsView({ companyId }: { companyId: string }) {
  const t = useTranslations('company.permissions')
  const { company } = useCurrentCompany()
  const can = useCompanyPermissions(company)
  const projects = useProjects(companyId)
  const current = useCurrentProject()
  const [chosen, setChosen] = useQueryState('projectId', parseAsString)
  const list = projects.data ?? []
  // ?projectId= (o link do chat) só vale se for um projeto da lista
  const known = list.some((project) => project.id === chosen) ? chosen : null
  const waitingList = chosen !== null && projects.isPending
  const projectId = known ?? (waitingList ? undefined : current.project?.id)
  const pending = waitingList || (known === null && current.isPending)
  const canRevoke = can?.revokeException ?? false
  const canEdit = can?.editPermissions ?? false
  const canGrant = can?.grantException ?? false

  const selector =
    list.length > 0 && projectId ? (
      <NativeSelect
        size="sm"
        aria-label={t('project')}
        value={projectId}
        onChange={(event) => void setChosen(event.target.value)}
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
  if (pending) {
    body = <Skeleton className="h-64 w-full" />
  } else if (!projectId) {
    body = <p className="text-sm text-text-muted">{t('noProject')}</p>
  } else {
    body = (
      <PermissionsBody
        key={projectId}
        companyId={companyId}
        projectId={projectId}
        canRevoke={canRevoke}
        canEdit={canEdit}
        canGrant={canGrant}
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
