'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { useQueryClient } from '@tanstack/react-query'
import { cn } from 'cn'
import { CheckIcon, PauseIcon } from 'lucide-react'
import { toast } from 'sonner'

import { AgentFace } from '@/components/agent-face'
import { FormAlert } from '@/components/form-alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item'
import { Textarea } from '@/components/ui/textarea'
import { approvalsRootKey } from '@/hooks/use-approvals'
import { useDecideApproval } from '@/hooks/use-decide-approval'
import { useResumeTask } from '@/hooks/use-plan-actions'
import { usePlans } from '@/hooks/use-plans'
import { useSecondsUntil } from '@/hooks/use-seconds-until'
import { useUndoApproval } from '@/hooks/use-undo-approval'
import { Link } from '@/i18n/navigation'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import type { ApprovalItem } from '@/lib/api/types'
import { initialsOf } from '@/lib/initials'

import { blockingOf, useApprovalClock } from './approval-format'
import { HireApproval, HiredLink } from './hire-approval'
import {
  AlwaysCheckbox,
  PermissionApproval,
  PermissionHeader,
  usePermissionThing,
} from './permission-approval'
import { UndoBar } from './undo-bar'

/** Limite do motivo da recusa (apps/api). */
const REJECT_REASON_MAX = 500

/** 409/410 ao decidir: a lista recarregada já mostra quem decidiu ou que expirou. */
const SHOWN_BY_LIST = ['approval_already_decided', 'approval_expired']

/** Selo de status do Paper: 22px, cantos xs, 12/600. */
const statusBadge = 'h-[22px] gap-1.5 rounded-xs px-2 text-xs'

/** Etiqueta do tipo nos cartões resumidos (Paper: 20px, cantos xs, 12/600). */
const TYPE_BADGE: Record<ApprovalItem['type'], string> = {
  hire: 'bg-info-bg text-info',
  permission: 'bg-primary-bg text-primary-text',
  skill_share: 'bg-fill-2 text-text',
  publish: 'bg-warn-bg text-warn-text',
  spend: 'bg-warn-bg text-warn-text',
}

/** Nome que dá título ao cartão: o candidato ou, nos outros tipos, o agente. */
const titleOf = (item: ApprovalItem) => item.hire?.name ?? item.requestedBy.name

/** Rótulo do estado de um pedido decidido (`approvals.states`). */
function stateKey(item: ApprovalItem) {
  switch (item.status) {
    case 'executed':
      return item.hire ? 'executed' : 'approved'
    case 'expired':
      return 'expired'
    case 'failed':
      return 'notHired'
    case 'rejected':
      return 'rejected'
    default:
      return 'approved'
  }
}

function TypeBadge({ item }: { item: ApprovalItem }) {
  const t = useTranslations('approvals.types')
  return (
    <Badge
      shape="tag"
      className={cn('h-5 px-2 text-xs font-semibold', TYPE_BADGE[item.type])}
    >
      {t(item.type)}
    </Badge>
  )
}

/**
 * Pedido resumido da fila (Paper "Cartão · contratação"): rosto 32, tipo e
 * quem pediu, a ação 15/600, a linha mono do prazo e **Abrir**.
 */
export function ApprovalSummary({
  item,
  onOpen,
}: {
  item: ApprovalItem
  onOpen: () => void
}) {
  const t = useTranslations('approvals')
  const clock = useApprovalClock()
  const expiry = clock.expiry(item)
  const pending = item.status === 'pending'
  const face = item.hire
    ? { face: item.hire.iconFace, scheme: item.hire.iconScheme }
    : { face: item.requestedBy.iconFace, scheme: item.requestedBy.iconScheme }
  return (
    <Item variant="outline" className="gap-3 rounded-md px-4 py-3.5">
      <ItemMedia>
        <AgentFace
          agentId={item.requestedBy.agentId}
          name={titleOf(item)}
          icon={face}
          className="size-8"
        />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <TypeBadge item={item} />
          <span className="text-xs text-text-muted">
            {t('detail.requester', {
              name: item.requestedBy.name,
              role: item.requestedBy.roleTitle,
            })}
          </span>
        </div>
        <ItemTitle className="text-md font-semibold text-text">
          {item.hire ? (
            t('summary.hire', {
              name: item.hire.name,
              role: item.hire.roleTitle,
              squad: item.hire.squadName,
            })
          ) : item.permission ? (
            <PermissionWants item={item} permission={item.permission} />
          ) : (
            t('card.asks', {
              agent: item.requestedBy.name,
              type: t(`types.${item.type}`),
            })
          )}
        </ItemTitle>
        <p className="font-mono text-2xs text-text-muted">
          {!pending
            ? t('summary.decided', {
                state: t(`states.${stateKey(item)}`),
                // expirado não tem decisão: vale quando venceu
                time: clock.day(
                  item.status === 'expired'
                    ? item.expiresAt
                    : (item.decidedAt ?? item.createdAt),
                ),
              })
            : item.hire
              ? t('summary.hireMeta', {
                  model: item.hire.modelId,
                  expiry: expiry.label,
                })
              : expiry.label}
        </p>
      </ItemContent>
      <ItemActions>
        <Button
          variant="outline"
          className="px-3 font-semibold"
          onClick={onOpen}
        >
          {t('open')}
        </Button>
      </ItemActions>
    </Item>
  )
}

/**
 * O pedido aberto (Paper "Sua vez · Fila do projeto" e "Contratar · Sua vez ·
 * Aguardando aprovação"): contorno primary com halo primary-bg (amarelo
 * depois de 20 h), "Capri quer contratar" e o prazo, o candidato e as ações.
 * Decidido, mostra o estado: Desfazer por 30 s, quem decidiu, expirou,
 * contratado ou a falha.
 */
export function ApprovalCard({
  companyId,
  item,
  meId,
}: {
  companyId: string
  item: ApprovalItem
  meId: string | undefined
}) {
  const t = useTranslations('approvals')
  const common = useTranslations('common')
  const clock = useApprovalClock()
  const decide = useDecideApproval(companyId)
  const undo = useUndoApproval(companyId)
  const seconds = useSecondsUntil(item.undoUntil ?? null)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [always, setAlways] = useState(false)

  const pending = item.status === 'pending'
  const decidedByMe =
    (item.status === 'approved' || item.status === 'rejected') &&
    item.decidedBy?.userId !== undefined &&
    item.decidedBy.userId === meId
  const undoing = decidedByMe && seconds > 0
  const expiry = clock.expiry(item)
  const blocking = blockingOf(item)
  const error = decide.error ?? undo.error
  const errorCode = error ? errorCodeOf(error) : null
  const decidedAt = item.decidedAt ?? item.createdAt

  return (
    <Card
      role="article"
      aria-label={titleOf(item)}
      className={cn(
        'relative gap-3 rounded-md border p-4 ring-0',
        pending
          ? expiry.warn
            ? 'border-warn shadow-[0_0_0_3px_var(--color-warn-bg)]'
            : 'border-primary shadow-[0_0_0_3px_var(--color-primary-bg)]'
          : undoing
            ? 'border-border pb-5'
            : item.status === 'expired'
              ? 'border-0 border-l-3 border-l-warn'
              : 'border-border bg-fill-1',
      )}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {blocking ? (
          <BlockedHeader item={item} />
        ) : pending && item.permission ? (
          <PermissionHeader item={item} />
        ) : pending ? (
          <>
            <AgentFace
              agentId={item.requestedBy.agentId}
              name={item.requestedBy.name}
              icon={{
                face: item.requestedBy.iconFace,
                scheme: item.requestedBy.iconScheme,
              }}
            />
            <span className="font-display text-base font-semibold text-text">
              {item.requestedBy.name}
            </span>
            <span className="grow text-sm font-medium text-text-muted">
              {item.hire ? t('card.wantsToHire') : t(`types.${item.type}`)}
            </span>
            <Badge
              variant={expiry.warn ? 'warn' : 'muted'}
              shape="tag"
              className={cn(
                'h-[22px] px-[7px] font-mono text-2xs',
                !expiry.warn && 'bg-transparent font-normal',
              )}
            >
              {expiry.label}
            </Badge>
          </>
        ) : (
          <>
            <StatusBadge item={item} undoing={undoing} />
            <span className="grow text-xs font-medium text-text-muted">
              {[
                t(`types.${item.type}`),
                item.requestedBy.name,
                item.hire?.name,
                item.permission?.command ?? item.permission?.path,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <span className="font-mono text-2xs text-text-muted">
              {clock.time(decidedAt)}
            </span>
          </>
        )}
      </div>

      {blocking ? (
        <BlockedBody companyId={companyId} item={item} blocking={blocking} />
      ) : null}
      {item.hire && pending ? <HireApproval hire={item.hire} /> : null}
      {item.permission && pending ? (
        <PermissionApproval item={item} permission={item.permission} />
      ) : null}

      {pending ? (
        rejecting ? (
          <RejectForm
            agent={item.requestedBy.name}
            reason={reason}
            onReason={setReason}
            busy={decide.isPending}
            onCancel={() => setRejecting(false)}
            onConfirm={() =>
              decide.mutate(
                {
                  approvalId: item.id,
                  decision: 'reject',
                  reason: reason.trim() || undefined,
                },
                {
                  // desfazer a recusa volta aos botões, não ao motivo
                  onSuccess: () => {
                    setRejecting(false)
                    setReason('')
                  },
                },
              )
            }
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              className="px-3.5 font-semibold max-md:h-11 max-md:flex-1"
              disabled={decide.isPending}
              onClick={() =>
                decide.mutate({
                  approvalId: item.id,
                  decision: 'approve',
                  ...(item.canAlways && always && { always: true }),
                })
              }
            >
              {item.hire || item.permission ? (
                <CheckIcon aria-hidden="true" />
              ) : null}
              {item.hire
                ? t('card.hire')
                : item.permission
                  ? t('permission.approve', { action: item.permission.action })
                  : t('card.approve')}
            </Button>
            <Button
              variant={item.permission ? 'ghost' : 'outline'}
              className={cn(
                'px-3 font-semibold max-md:h-11',
                item.permission && 'text-text-muted',
              )}
              disabled={decide.isPending}
              onClick={() => setRejecting(true)}
            >
              {t('card.reject')}
            </Button>
            {item.permission && item.canAlways ? (
              <AlwaysCheckbox
                id={`always-${item.id}`}
                agent={item.requestedBy.name}
                checked={always}
                disabled={decide.isPending}
                onCheckedChange={setAlways}
              />
            ) : null}
          </div>
        )
      ) : undoing ? (
        <UndoBar
          rejected={item.status === 'rejected'}
          action={item.permission?.action}
          seconds={seconds}
          pending={undo.isPending}
          onUndo={() => undo.mutate(item.id)}
        />
      ) : (
        <DecidedState item={item} decidedAt={decidedAt} byMe={decidedByMe} />
      )}

      {errorCode && !SHOWN_BY_LIST.includes(errorCode) ? (
        <FormAlert>{common(`errors.${errorCode}`)}</FormAlert>
      ) : null}
    </Card>
  )
}

type Blocking = NonNullable<ReturnType<typeof blockingOf>>

/**
 * Cabeça do pedido expirado que pausou o passo (Paper "Expirado · Pausado
 * Sem aprovação"): selo warn com a pausa, rosto 20, nome e "expirou {quando}".
 */
function BlockedHeader({ item }: { item: ApprovalItem }) {
  const t = useTranslations('approvals.blocked')
  const clock = useApprovalClock()
  const { requestedBy } = item
  return (
    <>
      <Badge variant="warn" shape="tag" className={statusBadge}>
        <PauseIcon aria-hidden="true" className="fill-current" />
        {t('badge')}
      </Badge>
      <AgentFace
        agentId={requestedBy.agentId}
        name={requestedBy.name}
        icon={{ face: requestedBy.iconFace, scheme: requestedBy.iconScheme }}
        className="size-5"
      />
      <span className="grow font-display text-sm font-semibold text-text">
        {requestedBy.name}
      </span>
      <span className="font-mono text-2xs text-text-muted">
        {t('when', { time: clock.day(item.expiresAt) })}
      </span>
    </>
  )
}

/**
 * Corpo do pedido expirado que pausou o passo: o que aconteceu, por que nada
 * roda e **Retomar e pedir de novo** (a API faz um pedido novo de 24 h e
 * retoma a tarefa; o item sai da fila no recarregar) ao lado de **Ver a tarefa**.
 */
function BlockedBody({
  companyId,
  item,
  blocking,
}: {
  companyId: string
  item: ApprovalItem
  blocking: Blocking
}) {
  const t = useTranslations('approvals.blocked')
  const common = useTranslations('common')
  const queryClient = useQueryClient()
  const projectId = item.project.id
  const resume = useResumeTask(companyId, projectId)
  const plans = usePlans(companyId, projectId)
  const { noun: thing } = usePermissionThing(blocking.permission)
  const { planId, taskId } = blocking.task
  const threadId = plans.data
    ?.find((plan) => plan.id === planId)
    ?.tasks.find((task) => task.id === taskId)?.threadId
  const feed = `/projects/${encodeURIComponent(projectId)}/feed`

  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-xl leading-6 font-semibold text-text">
          {t('title', { thing, agent: item.requestedBy.name })}
        </h2>
        <p className="text-sm leading-[18px] font-medium text-text-muted">
          {t('body')}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className="px-3.5 font-semibold max-md:h-11 max-md:flex-1"
          disabled={resume.isPending}
          onClick={() =>
            resume.mutate(
              { planId, taskId },
              {
                onSuccess: () =>
                  void queryClient.invalidateQueries({
                    queryKey: approvalsRootKey(companyId),
                  }),
                onError: (error) => toast.error(common(errorMessageKey(error))),
              },
            )
          }
        >
          {t('resume')}
        </Button>
        <Button
          asChild
          variant="outline"
          className="px-3 font-semibold max-md:h-11"
        >
          <Link
            href={
              threadId ? `${feed}?thread=${encodeURIComponent(threadId)}` : feed
            }
          >
            {t('seeTask')}
          </Link>
        </Button>
      </div>
    </>
  )
}

/** "{agente} quer liberar {coisa}" no cartão resumido. */
function PermissionWants({
  item,
  permission,
}: {
  item: ApprovalItem
  permission: NonNullable<ApprovalItem['permission']>
}) {
  const t = useTranslations('approvals.permission')
  const { thing } = usePermissionThing(permission)
  return t('wants', { agent: item.requestedBy.name, thing })
}

function StatusBadge({
  item,
  undoing,
}: {
  item: ApprovalItem
  undoing: boolean
}) {
  const t = useTranslations('approvals.states')
  if (item.status === 'approved' || item.status === 'executed') {
    return (
      <Badge variant="live" shape="tag" className={statusBadge}>
        <CheckIcon aria-hidden="true" />
        {undoing ? t('youApproved') : t(stateKey(item))}
      </Badge>
    )
  }
  if (item.status === 'expired') {
    return (
      <Badge variant="warn" shape="tag" className={statusBadge}>
        {t('expired')}
      </Badge>
    )
  }
  return (
    <Badge variant="muted" shape="tag" className={statusBadge}>
      {undoing ? t('youRejected') : t(stateKey(item))}
    </Badge>
  )
}

/** Depois da decisão: quem decidiu e quando, sem botões (Paper "Decidido por outra pessoa"). */
function DecidedState({
  item,
  decidedAt,
  byMe,
}: {
  item: ApprovalItem
  decidedAt: string
  /** Quem decidiu é quem está vendo: "Você aprovou às…". */
  byMe: boolean
}) {
  const t = useTranslations('approvals')
  const clock = useApprovalClock()
  const line = 'font-display text-lg font-semibold text-text'

  if (item.status === 'expired') {
    return item.hire ? <p className={line}>{t('states.expiredHire')}</p> : null
  }
  if (item.status === 'executed') {
    return item.hire ? (
      <HiredLink agentId={item.hiredAgentId} name={item.hire.name} />
    ) : null
  }
  if (item.status === 'failed') {
    return (
      <p className={cn(line, 'text-danger-text')}>
        {t('states.failed', { reason: item.failureReason ?? '' })}
      </p>
    )
  }
  const name = item.decidedBy?.name ?? ''
  return (
    <>
      <div className="flex items-center gap-2.5">
        <Avatar variant="initials" className="size-7">
          <AvatarFallback className="bg-surface font-display text-2xs">
            {initialsOf(name)}
          </AvatarFallback>
        </Avatar>
        <p className={line}>
          {t(
            item.status === 'rejected'
              ? byMe
                ? 'states.youRejectedAt'
                : 'states.rejectedBy'
              : byMe
                ? 'states.youApprovedAt'
                : 'states.approvedBy',
            { name, time: clock.time(decidedAt) },
          )}
        </p>
      </div>
      {item.rejectReason ? (
        <p className="text-sm text-text-muted">
          {t('card.quote', { text: item.rejectReason })}
        </p>
      ) : null}
    </>
  )
}

/** Recusar abre o motivo opcional (até 500), que volta ao agente. */
function RejectForm({
  agent,
  reason,
  onReason,
  busy,
  onCancel,
  onConfirm,
}: {
  agent: string
  reason: string
  onReason: (value: string) => void
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  const t = useTranslations('approvals.card')
  return (
    <div className="flex flex-col gap-3">
      <Field>
        <FieldLabel htmlFor="reject-reason">{t('rejectReason')}</FieldLabel>
        <Textarea
          id="reject-reason"
          value={reason}
          maxLength={REJECT_REASON_MAX}
          onChange={(event) => onReason(event.target.value)}
        />
        <FieldDescription>{t('rejectHint', { agent })}</FieldDescription>
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="destructive-outline"
          className="px-3.5"
          disabled={busy}
          onClick={onConfirm}
        >
          {t('confirmReject')}
        </Button>
        <Button
          variant="ghost"
          className="px-3 font-semibold text-text-muted"
          onClick={onCancel}
        >
          {t('cancel')}
        </Button>
      </div>
    </div>
  )
}
