'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { Check, Pause, X } from 'lucide-react'

import { AgentActivity } from '@/components/agent-activity'
import { AgentFace } from '@/components/agent-face'
import { RankBars } from '@/components/agent-rank'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Link } from '@/i18n/navigation'
import type {
  PlanAgent,
  PlanTask,
  PlanTaskActivity,
  PlanTaskStatus,
} from '@/lib/api/types'

import { activitiesOf, agentOf, usePlanFormat } from './plan-format'
import { DocGlyph } from './plan-icons'

const NO_AGENTS: ReadonlySet<string> = new Set()

/** Cor do status (Task 17): Trabalhando/Concluído live; Esperando/Na fila info… */
type Tone = 'live' | 'info' | 'warn' | 'danger' | 'muted'

const TEXT: Record<Tone, string> = {
  live: 'text-live-text',
  info: 'text-info',
  warn: 'text-warn-text',
  danger: 'text-danger-text',
  muted: 'text-text-muted',
}

/** Estado da tarefa no cartão: rótulo, detalhe, cor e o fundo do cartão. */
type Look = {
  tone: Tone
  label: string
  detail: ReactNode
  /** Cartão de alerta (warn-bg / danger-bg). */
  alert?: 'warn' | 'danger'
  /** Barra "Trabalhando · k de m". */
  bar?: number
  /** Ícone de status (18 px). */
  icon:
    'waiting' | 'working' | 'done' | 'paused' | 'failed' | 'cancelled' | 'alert'
}

const doneOf = (task: PlanTask) =>
  task.subtasks.filter((sub) => sub.status === 'done').length

function useLook(
  task: PlanTask,
  starting: boolean,
  busyAgents: ReadonlySet<string>,
): Look {
  const t = useTranslations('plan.task')
  const fmt = usePlanFormat()
  const total = task.subtasks.length
  const done = doneOf(task)
  const progress = total > 0 ? t('detail.progress', { done, total }) : null
  // Sem líder pesa mais que o Começando (a tarefa não tem para onde ir)
  if (starting && task.status !== 'waiting_leader') {
    const agent = agentOf(task)
    return {
      tone: 'info',
      icon: 'waiting',
      label: t('status.starting'),
      detail: agent ? t('detail.goesTo', { agent: agent.name }) : null,
    }
  }
  const working = new Set(
    activitiesOf(task)
      .filter((activity) => activity.state === 'working')
      .map((activity) => activity.agentId),
  ).size
  // na fila: só diz por quê quando o agente trabalha em outra tarefa do plano
  // (a fila do runner cheio não chega na tela)
  const queuedDetail = () => {
    const agentId = task.activity?.agentId ?? agentOf(task)?.id
    if (agentId === undefined || !busyAgents.has(agentId)) return null
    return t('detail.busy', {
      agent: task.activity?.agentName ?? agentOf(task)!.name,
    })
  }
  switch (task.status) {
    case 'pending':
      return task.dependsOn.length > 0
        ? {
            tone: 'info',
            icon: 'waiting',
            label: t('status.waitingDeps'),
            detail: t('detail.deps', {
              count: task.dependsOn.length,
              list: fmt.list(task.dependsOn),
            }),
          }
        : {
            tone: 'info',
            icon: 'waiting',
            label: t('status.waiting'),
            detail: t('detail.leaderDistributes'),
          }
    case 'waiting_leader':
    case 'waiting_reviewer':
      return {
        tone: 'warn',
        icon: 'alert',
        alert: 'warn',
        label:
          task.status === 'waiting_leader'
            ? t('status.noLeader')
            : t('status.noReviewer'),
        detail: (
          <Link href="/teams" className="font-semibold text-primary-text">
            {t('detail.openTeams')}
          </Link>
        ),
      }
    case 'distributing':
    case 'working':
    case 'reviewing':
      return task.queued
        ? {
            tone: 'info',
            icon: 'waiting',
            label: t('status.queued'),
            detail: queuedDetail(),
          }
        : {
            tone: 'live',
            icon: 'working',
            label: t('status.working'),
            detail:
              progress ??
              (task.status === 'distributing'
                ? t('detail.leaderDistributes')
                : working > 0
                  ? t('detail.agents', { count: working })
                  : null),
            bar: total > 0 ? (done / total) * 100 : undefined,
          }
    case 'paused_no_approval':
      return {
        tone: 'warn',
        icon: 'paused',
        alert: 'warn',
        label: t('status.paused'),
        detail: t('detail.paused'),
      }
    case 'paused_no_credit':
      return {
        tone: 'danger',
        icon: 'paused',
        alert: 'danger',
        label: t('status.noCredit'),
        detail: t('detail.noCredit'),
      }
    case 'failed':
      return {
        tone: 'danger',
        icon: 'failed',
        alert: 'danger',
        label: t('status.failed'),
        detail: t('detail.failed', { count: task.attempts }),
      }
    case 'done':
      return {
        tone: 'live',
        icon: 'done',
        label: t('status.done'),
        detail: progress,
      }
    case 'cancelled':
      return {
        tone: 'muted',
        icon: 'cancelled',
        label: t('status.cancelled'),
        detail:
          total > 0
            ? t('detail.stoppedAt', { done, total })
            : t('detail.notStarted'),
      }
  }
}

/**
 * Cartão de uma tarefa no grafo do painel (Task 17: 194 de largura, padding
 * 12/12/14, gap 10): ícone de status e "{n} · {título}", a linha do agente
 * (rosto de 20, nome, rank e squad em mono; "revisor" no Verificar; rosto
 * tracejado em Sem líder / Sem revisor), o status com o detalhe e, com
 * subtarefas, a barra e a lista "Concluído / Trabalhando / Na fila".
 * Documentar é o cartão tracejado compacto.
 */
export function PlanTaskCard({
  task,
  starting = false,
  busyAgents = NO_AGENTS,
}: {
  task: PlanTask
  /** O plano está "Começando" e esta tarefa vai para o líder em instantes. */
  starting?: boolean
  /** Quem trabalha agora no plano (`busyAgents`): explica o "Na fila". */
  busyAgents?: ReadonlySet<string>
}) {
  const t = useTranslations('plan.task')
  const tCard = useTranslations('plan.card')
  const tPlan = useTranslations('plan')
  const look = useLook(task, starting, busyAgents)
  const activities = activitiesOf(task)

  // as dependências, em texto, em qualquer estado (o traço do grafo não diz de quem)
  const deps =
    task.dependsOn.length > 0 ? (
      <span className="sr-only">
        {tCard('after', { list: task.dependsOn.join(', ') })}
      </span>
    ) : null
  const statusLine = (
    <p className="flex flex-wrap items-center gap-1 text-xs leading-xs whitespace-nowrap">
      <span className={cn('font-semibold', TEXT[look.tone])}>{look.label}</span>
      {look.detail ? (
        <span className="font-medium text-text-muted">{look.detail}</span>
      ) : null}
    </p>
  )

  if (task.kind === 'document') {
    const cancelled = task.status === 'cancelled'
    return (
      <Card
        className={cn(
          'w-[194px] gap-1.5 rounded-md border border-dashed border-border-hover bg-fill-1 px-3 py-2.5 ring-0',
          cancelled && 'opacity-70',
        )}
      >
        <div className="flex items-center gap-2">
          {task.status === 'done' ? (
            <Check
              aria-hidden="true"
              className="size-4 shrink-0 text-live-text"
            />
          ) : (
            <DocGlyph className="size-4 shrink-0 text-text" />
          )}
          <h4 className="flex-1 text-sm leading-sm font-semibold text-text">
            {t('title', { n: task.n, title: task.title })}
          </h4>
          <span className="font-mono text-2xs leading-2xs text-text-muted">
            {cancelled ? t('notRun') : (task.assignee?.name ?? tPlan('capri'))}
          </span>
        </div>
        {deps}
        {statusLine}
      </Card>
    )
  }

  const agent = agentOf(task)
  const missing =
    task.status === 'waiting_leader'
      ? t('noLeader')
      : task.status === 'waiting_reviewer'
        ? t('noReviewer')
        : null
  const side =
    task.kind === 'verify' ? t('reviewer') : (task.squad?.name ?? null)

  return (
    <Card
      className={cn(
        'w-[194px] gap-2.5 rounded-md border px-3 pt-3 pb-3.5 ring-0',
        look.alert === 'warn'
          ? 'border-warn-bg bg-warn-bg'
          : look.alert === 'danger'
            ? 'border-danger-bg bg-danger-bg'
            : 'border-border bg-surface',
        task.status === 'cancelled' && 'opacity-70',
      )}
    >
      <div className="flex items-start gap-2">
        <StatusIcon icon={look.icon} tone={look.tone} />
        <h4 className="text-base leading-sm font-semibold text-text">
          {t('title', { n: task.n, title: task.title })}
        </h4>
      </div>
      <div className="flex items-center gap-1.5">
        {missing ? (
          <>
            <span
              aria-hidden="true"
              className="size-5 shrink-0 rounded-full border-[1.5px] border-dashed border-warn"
            />
            <span className="text-xs font-semibold text-warn-text">
              {missing}
            </span>
          </>
        ) : agent ? (
          <AgentLine agent={agent} />
        ) : null}
        <span className="flex-1" />
        {side ? (
          <span className="truncate font-mono text-2xs leading-2xs text-text-muted">
            {side}
          </span>
        ) : null}
      </div>
      {deps}
      <div className="border-t border-divider pt-2">{statusLine}</div>
      {look.bar !== undefined ? (
        <Progress
          value={look.bar}
          aria-label={look.label}
          className="-mt-1 bg-fill-2 *:data-[slot=progress-indicator]:bg-live"
        />
      ) : null}
      {activities.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs leading-xs font-semibold text-text-muted">
            {t('activityTitle')}
          </p>
          <ActivityList n={task.n} activities={activities} />
        </div>
      ) : null}
      {task.subtasks.length > 0 ? (
        <ul
          aria-label={t('subtasks', { n: task.n })}
          className="flex flex-col gap-1.5"
        >
          {task.subtasks.map((sub) => (
            <SubtaskRow key={sub.id} task={sub} />
          ))}
        </ul>
      ) : null}
    </Card>
  )
}

/**
 * "Atividade agora" (Paper "Rodando · O que cada agente faz"): uma linha por
 * execução da tarefa, "{agente} · {ferramenta}" ou "{agente} · na fila".
 */
export function ActivityList({
  n,
  activities,
  queuedText = 'queued',
  className,
}: {
  n: number
  activities: PlanTaskActivity[]
  /** O texto da fila: curto no painel, longo no chat. */
  queuedText?: 'queued' | 'queuedLong'
  className?: string
}) {
  const t = useTranslations('plan')
  return (
    <ul
      aria-label={t('task.activity', { n })}
      className={cn('flex flex-col gap-1.5', className)}
    >
      {activities.map((activity, index) => (
        <li key={`${activity.agentId}-${index}`}>
          <AgentActivity
            name={activity.agentName}
            state={activity.state}
            summary={activity.summary}
            fallback={
              activity.state === 'working'
                ? t('activity.working')
                : t(`activity.${queuedText}`)
            }
          />
        </li>
      ))}
    </ul>
  )
}

function AgentLine({ agent }: { agent: PlanAgent }) {
  return (
    <>
      <AgentFace
        agentId={agent.id}
        name={agent.name}
        icon={{ face: agent.iconFace, scheme: agent.iconScheme }}
        className="size-5"
      />
      <span className="font-display text-sm leading-xs font-semibold text-text">
        {agent.name}
      </span>
      <RankBars rank={agent.rank} />
    </>
  )
}

type SubKey =
  'queued' | 'working' | 'paused' | 'noCredit' | 'failed' | 'done' | 'cancelled'

const SUB_STATUS: Record<PlanTaskStatus, { key: SubKey; tone: Tone }> = {
  pending: { key: 'queued', tone: 'info' },
  waiting_leader: { key: 'queued', tone: 'info' },
  waiting_reviewer: { key: 'queued', tone: 'info' },
  distributing: { key: 'working', tone: 'live' },
  working: { key: 'working', tone: 'live' },
  reviewing: { key: 'working', tone: 'live' },
  paused_no_approval: { key: 'paused', tone: 'warn' },
  paused_no_credit: { key: 'noCredit', tone: 'danger' },
  failed: { key: 'failed', tone: 'danger' },
  done: { key: 'done', tone: 'live' },
  cancelled: { key: 'cancelled', tone: 'muted' },
}

/** Subtarefa (Paper "Rodando · Líderes distribuindo"): rosto, nome, título e status. */
function SubtaskRow({ task }: { task: PlanTask }) {
  const t = useTranslations('plan.task.status')
  const status = task.queued
    ? { key: 'queued' as const, tone: 'info' as const }
    : SUB_STATUS[task.status]
  return (
    <li className="flex flex-col gap-0.5 text-xs leading-xs">
      <span className="flex items-center gap-1.5">
        {task.assignee ? (
          <>
            <AgentFace
              agentId={task.assignee.id}
              name={task.assignee.name}
              icon={{
                face: task.assignee.iconFace,
                scheme: task.assignee.iconScheme,
              }}
              className="size-4"
            />
            <span className="font-display font-semibold text-text">
              {task.assignee.name}
            </span>
          </>
        ) : null}
        <span className="flex-1" />
        <span className={cn('font-semibold', TEXT[status.tone])}>
          {t(status.key)}
        </span>
      </span>
      <span className="truncate text-text-muted">{task.title}</span>
    </li>
  )
}

function StatusIcon({ icon, tone }: { icon: Look['icon']; tone: Tone }) {
  const color = TEXT[tone]
  switch (icon) {
    case 'waiting':
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 18 18"
          className={cn('size-4.5 shrink-0', color)}
        >
          <circle
            cx="9"
            cy="9"
            r="8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeDasharray="2.6 2.2"
          />
        </svg>
      )
    case 'working':
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 18 18"
          className={cn('size-4.5 shrink-0', color)}
        >
          <circle
            cx="9"
            cy="9"
            r="8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <circle cx="9" cy="9" r="4" fill="currentColor" />
        </svg>
      )
    case 'done':
      return (
        <Check aria-hidden="true" className={cn('size-4.5 shrink-0', color)} />
      )
    case 'paused':
      return (
        <span
          aria-hidden="true"
          className={cn(
            'flex size-4.5 shrink-0 items-center justify-center rounded-full',
            tone === 'warn' ? 'bg-warn' : 'bg-danger',
          )}
        >
          <Pause className="size-2.5 fill-on-primary text-on-primary" />
        </span>
      )
    case 'failed':
      return (
        <span
          aria-hidden="true"
          className="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-danger"
        >
          <X className="size-2.5 text-on-primary" strokeWidth={3} />
        </span>
      )
    case 'cancelled':
      return (
        <span
          aria-hidden="true"
          className="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-fill-2"
        >
          <X className="size-2.5 text-text-muted" strokeWidth={3} />
        </span>
      )
    case 'alert':
      return (
        <span
          aria-hidden="true"
          className="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-warn text-2xs font-bold text-on-primary"
        >
          !
        </span>
      )
  }
}
