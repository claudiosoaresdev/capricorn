'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { Check, Pause, X } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import { useResumeTask, useRetryTask } from '@/hooks/use-plan-actions'
import { Link } from '@/i18n/navigation'
import { errorMessageKey } from '@/lib/api/errors'
import type {
  CompanyMembership,
  PlanAgent,
  PlanTask,
  PlanView,
} from '@/lib/api/types'
import { squadHref } from '@/lib/company/paths'

import { agentOf, busyAgents, doneCount, usePlanFormat } from './plan-format'

type PlanStatusBoxProps = {
  plan: PlanView
  companyId: string
  projectId: string
  /** A empresa da pessoa: Dono/Admin veem "Aumentar limite" no Sem crédito. */
  membership: CompanyMembership | null | undefined
}

type Tone = 'warn' | 'danger' | 'muted'

const BORDER: Record<Tone, string> = {
  warn: 'border-l-warn',
  danger: 'border-l-danger',
  muted: 'border-l-text-disabled',
}
const BADGE: Record<Tone, string> = {
  warn: 'bg-warn-bg text-warn-text',
  danger: 'bg-danger-bg text-danger-text',
  muted: 'bg-fill-2 text-text-muted',
}

/** Um passo parado que a pessoa destrava: a tarefa de cima e quem segura. */
type Stuck = { top: PlanTask; step: PlanTask }

/** Passos pausados sem aprovação (a tarefa ou uma subtarefa da rodada). */
const pausedSteps = (plan: PlanView): Stuck[] =>
  plan.tasks.flatMap((top) =>
    [top, ...top.subtasks]
      .filter((step) => step.pausedApproval)
      .map((step) => ({ top, step })),
  )

/** Passos despachados que esperam vaga no runner ("Na fila", Task 17). */
const queuedSteps = (plan: PlanView): Stuck[] =>
  plan.tasks.flatMap((top) =>
    [top, ...top.subtasks]
      .filter((step) => step.queued)
      .map((step) => ({ top, step })),
  )

/** Passos que falharam: a tarefa, ou a subtarefa cuja mãe ainda não falhou. */
const failedSteps = (plan: PlanView): Stuck[] =>
  plan.tasks.flatMap((top) =>
    top.status === 'failed'
      ? [{ top, step: top }]
      : top.subtasks
          .filter((step) => step.status === 'failed')
          .map((step) => ({ top, step })),
  )

/** Um aviso por squad sem crédito (as tarefas paradas pelo limite). */
function noCreditSquads(plan: PlanView) {
  const squads = new Map<string, { name: string; agent: PlanAgent | null }>()
  for (const top of plan.tasks) {
    const stopped = [top, ...top.subtasks].find(
      (step) => step.status === 'paused_no_credit',
    )
    if (stopped && top.squad && !squads.has(top.squad.id)) {
      squads.set(top.squad.id, {
        name: top.squad.name,
        agent: agentOf(stopped),
      })
    }
  }
  return [...squads.entries()]
}

/**
 * O que acontece com o plano, abaixo do cartão no chat: "O plano começou"
 * (a API não diz quem iniciou ou cancelou, então o texto é neutro), quantos
 * agentes trabalham e quantos esperam (Paper "Rodando · O que cada agente
 * faz"), as linhas
 * "Tarefa {n} na fila", os cartões de passo (Paper "Pausado · Sem
 * aprovação", "Falhou", "Sem crédito" e, da Task 17, "Sem líder", "Sem
 * revisor" e "Cancelado") e, no fim, "Plano Concluído" com
 * a fonte (a ficha), a duração e o custo estimado.
 */
export function PlanStatusBox({
  plan,
  companyId,
  projectId,
  membership,
}: PlanStatusBoxProps) {
  const canEditLimits = useCompanyPermissions(membership)?.editLimits ?? false
  const t = useTranslations('plan')
  const common = useTranslations('common')
  const fmt = usePlanFormat()
  const resume = useResumeTask(companyId, projectId)
  const retry = useRetryTask(companyId, projectId)
  const onError = (error: unknown) => {
    toast.error(common(errorMessageKey(error)))
  }
  const feedHref = `/projects/${projectId}/feed`
  const feedOf = (task: PlanTask) =>
    task.threadId
      ? `${feedHref}?thread=${encodeURIComponent(task.threadId)}`
      : feedHref
  const chatOf = (agent: PlanAgent) =>
    `/projects/${projectId}/agents/${agent.id}`
  const progress = { done: doneCount(plan), total: plan.tasks.length }
  const finished = plan.status === 'completed' || plan.status === 'cancelled'
  const busy = busyAgents(plan)

  return (
    <div className="flex flex-col gap-4">
      {plan.startedAt ? (
        <SystemLine tone="live">
          {t('timeline.started', { time: fmt.time(plan.startedAt) })}
        </SystemLine>
      ) : null}

      {plan.status === 'running' && plan.working + plan.queued > 0 ? (
        <SystemLine tone="live">
          {t('timeline.working', {
            working: plan.working,
            queued: plan.queued,
          })}
        </SystemLine>
      ) : null}

      {finished
        ? null
        : queuedSteps(plan).map(({ top, step }) => {
            const agent = agentOf(step)
            const agentId = step.activity?.agentId ?? agent?.id
            // ocupado em outra tarefa do plano; senão, sem dizer por quê
            const key =
              agentId !== undefined && busy.has(agentId)
                ? 'timeline.queuedBusy'
                : 'timeline.queued'
            return (
              <SystemLine key={`queued-${step.id}`} tone="info">
                {t(key, {
                  n: top.n,
                  agent:
                    step.activity?.agentName ?? agent?.name ?? t('box.agent'),
                })}
              </SystemLine>
            )
          })}

      {finished
        ? null
        : plan.tasks
            .filter(
              (task) =>
                task.status === 'waiting_leader' ||
                task.status === 'waiting_reviewer',
            )
            .map((task) => {
              const key =
                task.status === 'waiting_leader' ? 'noLeader' : 'noReviewer'
              const title =
                key === 'noLeader'
                  ? t('box.noLeader.title', {
                      squad: task.squad?.name ?? t('box.squad'),
                    })
                  : t('box.noReviewer.title')
              return (
                <StepCard
                  key={task.id}
                  tone="warn"
                  badge={
                    <>
                      <span aria-hidden="true" className="font-bold">
                        !
                      </span>
                      {t(`box.${key}.badge`)}
                    </>
                  }
                  subject={t('box.task', { n: task.n, title: task.title })}
                  title={title}
                  body={
                    key === 'noLeader'
                      ? t('box.noLeader.body', { n: task.n })
                      : t('box.noReviewer.body')
                  }
                >
                  <Button asChild className="h-8 px-3.5 font-semibold">
                    <Link
                      href={task.squad ? squadHref(task.squad.id) : '/teams'}
                    >
                      {t(`box.${key}.teams`)}
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="ghost"
                    className="h-8 px-3 font-semibold text-text-muted"
                  >
                    <Link href={feedOf(task)}>{t(`box.${key}.feed`)}</Link>
                  </Button>
                </StepCard>
              )
            })}

      {finished
        ? null
        : pausedSteps(plan).map(({ top, step }) => {
            const agent = agentOf(step)
            const name = agent?.name ?? t('box.agent')
            const approval = step.pausedApproval!
            return (
              <StepCard
                key={step.id}
                tone="warn"
                badge={
                  <>
                    <Pause
                      aria-hidden="true"
                      className="size-2.5 fill-current"
                    />
                    {t('box.paused.badge')}
                  </>
                }
                subject={t('box.task', { n: top.n, title: top.title })}
                meta={t('box.paused.expired', {
                  time: fmt.time(approval.expiredAt),
                })}
                title={t('box.paused.title', { agent: name })}
                body={t('box.paused.body')}
                code={approval.summary}
              >
                <Button
                  className="h-8 px-3.5 font-semibold"
                  disabled={resume.isPending}
                  onClick={() =>
                    resume.mutate(
                      { planId: plan.id, taskId: top.id },
                      { onError },
                    )
                  }
                >
                  {t('box.paused.resume')}
                </Button>
                {agent ? (
                  <Button
                    asChild
                    variant="ghost"
                    className="h-8 px-3 font-semibold text-text-muted"
                  >
                    <Link href={chatOf(agent)}>
                      {t('box.paused.talk', { agent: name })}
                    </Link>
                  </Button>
                ) : null}
              </StepCard>
            )
          })}

      {finished
        ? null
        : failedSteps(plan).map(({ top, step }) => {
            const agent = agentOf(step)
            return (
              <StepCard
                key={step.id}
                tone="danger"
                badge={
                  <>
                    <X
                      aria-hidden="true"
                      className="size-2.5"
                      strokeWidth={3}
                    />
                    {t('box.failed.badge')}
                  </>
                }
                subject={t('box.task', { n: top.n, title: top.title })}
                meta={t('box.failed.attempts', { count: step.attempts })}
                title={t('box.failed.title', { title: step.title })}
                body={step.failureReason}
              >
                <Button
                  className="h-8 px-3.5 font-semibold"
                  disabled={retry.isPending}
                  onClick={() =>
                    retry.mutate(
                      { planId: plan.id, taskId: step.id },
                      { onError },
                    )
                  }
                >
                  {t('box.failed.retry')}
                </Button>
                {agent ? (
                  <Button
                    asChild
                    variant="ghost"
                    className="h-8 px-3 font-semibold text-text-muted"
                  >
                    <Link href={chatOf(agent)}>{t('box.failed.openRun')}</Link>
                  </Button>
                ) : null}
              </StepCard>
            )
          })}

      {finished
        ? null
        : noCreditSquads(plan).map(([squadId, squad]) => (
            <StepCard
              key={squadId}
              tone="danger"
              badge={
                <>
                  <Pause aria-hidden="true" className="size-2.5 fill-current" />
                  {t('box.noCredit.badge')}
                </>
              }
              subject={t('box.noCredit.squad', { squad: squad.name })}
              title={t('box.noCredit.title', { squad: squad.name })}
              body={t('box.noCredit.body', {
                agent: squad.agent?.name ?? squad.name,
              })}
            >
              {canEditLimits ? (
                <Button asChild className="h-8 px-3.5 font-semibold">
                  <Link href="/limits">{t('box.noCredit.increase')}</Link>
                </Button>
              ) : null}
              <Button
                asChild
                variant="ghost"
                className="h-8 px-3 font-semibold text-text-muted"
              >
                <Link href="/limits">{t('box.noCredit.spending')}</Link>
              </Button>
            </StepCard>
          ))}

      {plan.status === 'cancelled' && plan.finishedAt ? (
        <>
          <SystemLine tone="muted">
            {t('timeline.cancelled', { time: fmt.time(plan.finishedAt) })}
          </SystemLine>
          <StepCard
            tone="muted"
            badge={
              <>
                <X aria-hidden="true" className="size-2.5" strokeWidth={3} />
                {t('box.cancelled.badge')}
              </>
            }
            subject={t('box.cancelled.plan', { title: plan.title })}
            meta={t('box.cancelled.meta', {
              time: fmt.time(plan.finishedAt),
              ...progress,
            })}
            title={t('box.cancelled.title')}
            body={t('box.cancelled.body', { branch: plan.branch })}
          >
            <Button
              asChild
              variant="ghost"
              className="h-8 px-0 font-semibold text-text-muted"
            >
              <Link href={feedHref}>{t('box.cancelled.feed')}</Link>
            </Button>
          </StepCard>
        </>
      ) : null}

      {plan.status === 'completed' && plan.finishedAt ? (
        <>
          <p className="flex items-center justify-center gap-2 text-sm leading-sm font-medium text-text-muted">
            <Check aria-hidden="true" className="size-4 text-live-text" />
            <span>
              {t.rich('timeline.completed', {
                time: fmt.time(plan.finishedAt),
                strong: (chunks) => (
                  <strong className="font-semibold text-live-text">
                    {chunks}
                  </strong>
                ),
              })}
            </span>
          </p>
          <p className="text-xs leading-xs text-text-muted">
            {t.rich('timeline.source', {
              file: plan.fichaPath,
              elapsed: fmt.elapsed(
                plan.startedAt ?? plan.createdAt,
                plan.finishedAt,
              ),
              cost: fmt.usd(plan.costUsd),
              code: (chunks) => (
                <code className="font-mono text-text">{chunks}</code>
              ),
            })}
          </p>
        </>
      ) : null}
    </div>
  )
}

const LINE_DOT = {
  live: 'bg-live',
  info: 'bg-info',
  muted: 'bg-text-muted',
}

/** Linha de sistema do chat (ponto colorido, texto sm muted, centrada). */
function SystemLine({
  tone,
  children,
}: {
  tone: 'live' | 'info' | 'muted'
  children: ReactNode
}) {
  return (
    <p className="flex items-center justify-center gap-2 text-sm leading-sm font-medium text-text-muted">
      <span
        aria-hidden="true"
        className={cn('size-1.5 rounded-full', LINE_DOT[tone])}
      />
      {children}
    </p>
  )
}

/**
 * Cartão de passo (Paper: 560 de largura, padding 16, gap 12, borda esquerda
 * de 3 px na cor do estado, recuado 40 px): selo, assunto, hora em mono, o
 * título display, o texto, o bloco de código e as ações.
 */
function StepCard({
  tone,
  badge,
  subject,
  meta,
  title,
  body,
  code,
  children,
}: {
  tone: Tone
  badge: ReactNode
  subject: string
  meta?: string
  title: string
  body: string | null
  code?: string
  children: ReactNode
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        'ml-10 flex max-w-[560px] flex-col gap-3 rounded-md border-l-3 bg-surface p-4 max-md:ml-0',
        BORDER[tone],
      )}
    >
      <div className="flex items-center gap-2">
        <Badge
          shape="tag"
          className={cn('h-5.5 gap-1.5 px-2 font-semibold', BADGE[tone])}
        >
          {badge}
        </Badge>
        <span className="truncate text-xs leading-xs font-semibold text-text">
          {subject}
        </span>
        <span className="flex-1" />
        {meta ? (
          <span className="shrink-0 font-mono text-2xs leading-2xs text-text-muted">
            {meta}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-1">
        <h4 className="font-display text-lg leading-lg font-semibold text-text">
          {title}
        </h4>
        {body ? (
          <p className="text-sm leading-sm font-medium text-text-muted">
            {body}
          </p>
        ) : null}
      </div>
      {code ? (
        <pre className="rounded-sm bg-fill-1 px-3 py-2.5 font-mono text-sm leading-base whitespace-pre-wrap text-text">
          {code}
        </pre>
      ) : null}
      <div className="flex items-center gap-2">{children}</div>
    </section>
  )
}
