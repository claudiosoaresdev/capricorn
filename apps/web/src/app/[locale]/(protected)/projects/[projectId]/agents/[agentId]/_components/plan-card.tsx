'use client'

import { useFormatter, useTranslations } from 'next-intl'

import { cn } from 'cn'
import { Play } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { useStartPlan } from '@/hooks/use-plan-actions'
import { errorMessageKey } from '@/lib/api/errors'
import type { PlanTask, PlanView } from '@/lib/api/types'

import { CancelPlanButton } from './plan-cancel'
import {
  activitiesOf,
  agentOf,
  doneCount,
  isPlanStarting,
  squadCount,
  startingTasks,
  usePlanFormat,
} from './plan-format'
import { PlanGlyph } from './plan-icons'
import { ActivityList } from './plan-task-card'

type PlanCardProps = {
  plan: PlanView
  /** Quando o rascunho seguinte o substituiu (só no `replaced`). */
  replacedAt: string | null
  companyId: string
  projectId: string
  /** "Ajustar": foca o compositor (o pedido de ajuste é uma mensagem à Capri). */
  onAdjust: () => void
}

/**
 * Cartão do plano no chat da Capri (Paper "Montado · Aguardando início"):
 * "Plano · {título}", uma linha por tarefa (número, título e aceite, squad,
 * "após {deps}") e, no rascunho, "Iniciar plano", "Ajustar" e a estimativa.
 * Logo depois de iniciar, até um agente pegar a primeira tarefa, o rodapé é
 * "Começando o plano…" (Paper "Plano · Iniciado · Começando"); rodando,
 * cada tarefa mostra o que os agentes fazem nela agora.
 * Abaixo de `lg` (sem o painel), o cartão leva "Cancelar plano" enquanto o
 * plano não terminou. Substituído e Cancelado ficam recolhidos (Task 17): só o cabeçalho, com o
 * selo e a hora.
 */
export function PlanCard({
  plan,
  replacedAt,
  companyId,
  projectId,
  onAdjust,
}: PlanCardProps) {
  const t = useTranslations('plan.card')
  const common = useTranslations('common')
  const fmt = usePlanFormat()
  const start = useStartPlan(companyId, projectId)

  if (plan.status === 'replaced' || plan.status === 'cancelled') {
    const replaced = plan.status === 'replaced'
    const when = replaced ? replacedAt : plan.finishedAt
    return (
      <Card className="flex-row items-center gap-2 rounded-md bg-fill-1 px-3.5 py-3 ring-border">
        <PlanGlyph className="size-4 shrink-0 text-text-muted" />
        <h3
          className={cn(
            'font-display text-base leading-sm font-semibold text-text-muted',
            replaced && 'line-through',
          )}
        >
          {t('title', { title: plan.title })}
        </h3>
        <Badge variant="muted" shape="tag" className="h-5.5 px-2">
          {replaced ? t('replaced') : t('cancelled')}
        </Badge>
        <span className="flex-1" />
        {when ? (
          <span className="font-mono text-2xs leading-2xs text-text-muted">
            {replaced
              ? t('replacedAt', { time: fmt.time(when) })
              : t('cancelledAt', {
                  done: doneCount(plan),
                  total: plan.tasks.length,
                  time: fmt.time(when),
                })}
          </span>
        ) : null}
      </Card>
    )
  }

  const draft = plan.status === 'awaiting_start'
  const onStart = () =>
    start.mutate(plan.id, {
      onError: (error) => {
        toast.error(common(errorMessageKey(error)))
      },
    })

  // sem o painel (abaixo de lg), "Cancelar plano" mora no cartão
  const cancelBelowLg = (
    <CancelPlanButton
      plan={plan}
      companyId={companyId}
      projectId={projectId}
      className="h-8 gap-1.5 px-3 lg:hidden"
    />
  )

  return (
    <Card className="gap-0 rounded-md bg-surface py-0 ring-border">
      <header className="flex items-center gap-2 border-b border-divider px-3.5 py-3">
        <PlanGlyph className="size-4 shrink-0 text-text" />
        <h3 className="font-display text-base leading-sm font-semibold text-text">
          {t('title', { title: plan.title })}
        </h3>
        <span className="flex-1" />
        <span className="font-mono text-2xs leading-2xs text-text-muted">
          {t('counts', { tasks: plan.tasks.length, squads: squadCount(plan) })}
        </span>
      </header>
      <ol>
        {plan.tasks.map((task) => (
          <TaskRow key={task.id} task={task} plan={plan} />
        ))}
      </ol>
      {draft ? (
        <footer className="flex items-center gap-2 border-t border-divider px-3.5 py-3">
          <Button
            className="h-8 gap-1.5 px-3.5 font-semibold"
            disabled={start.isPending}
            onClick={onStart}
          >
            <Play aria-hidden="true" className="size-3.5 fill-current" />
            {t('start')}
          </Button>
          <Button
            variant="outline"
            className="h-8 px-3 font-semibold"
            onClick={onAdjust}
          >
            {t('adjust')}
          </Button>
          {cancelBelowLg}
          <span className="flex-1" />
          <span className="font-mono text-2xs leading-2xs text-text-muted">
            {t('estimate', {
              usd: fmt.usd(plan.estimateUsd),
              minutes: plan.estimateMinutes,
            })}
          </span>
        </footer>
      ) : isPlanStarting(plan) ? (
        <footer
          role="status"
          className="flex items-center gap-2.5 border-t border-divider bg-fill-1 px-3.5 py-3"
        >
          <Spinner
            role="presentation"
            aria-hidden="true"
            aria-label={undefined}
            className="size-4 shrink-0 text-primary"
          />
          <div className="flex min-w-0 flex-col">
            <span className="text-sm leading-sm font-semibold text-text">
              {t('starting.title')}
            </span>
            <StartingLeaders plan={plan} />
          </div>
          <span className="flex-1" />
          {cancelBelowLg}
          <span className="font-mono text-2xs leading-2xs text-text-muted max-md:hidden">
            {t('estimate', {
              usd: fmt.usd(plan.estimateUsd),
              minutes: plan.estimateMinutes,
            })}
          </span>
        </footer>
      ) : plan.status === 'completed' ? null : (
        <footer className="flex justify-end border-t border-divider px-3.5 py-3 lg:hidden">
          {cancelBelowLg}
        </footer>
      )}
    </Card>
  )
}

/** "Nyx e Vex recebem as tarefas 1 e 2 em instantes" (sem líder conhecido, o genérico). */
function StartingLeaders({ plan }: { plan: PlanView }) {
  const t = useTranslations('plan.card.starting')
  const format = useFormatter()
  const tasks = startingTasks(plan)
  const leaders = tasks.flatMap((task) => {
    const agent = agentOf(task)
    return agent ? [agent.name] : []
  })
  // o verbo concorda com os líderes ("Nyx recebe as tarefas 1 e 2")
  const names = [...new Set(leaders)]
  return (
    <span className="text-xs leading-xs text-text-muted">
      {leaders.length === tasks.length && leaders.length > 0
        ? t('leaders', {
            leaders: format.list(names, { type: 'conjunction' }),
            leaderCount: names.length,
            count: tasks.length,
            list: format.list(
              tasks.map((task) => String(task.n)),
              { type: 'conjunction' },
            ),
          })
        : t('generic')}
    </span>
  )
}

/** Uma tarefa do cartão: Verificar e Documentar têm textos fixos do Paper. */
function TaskRow({ task, plan }: { task: PlanTask; plan: PlanView }) {
  const t = useTranslations('plan.card')
  const tPlan = useTranslations('plan')
  const file = plan.fichaPath.slice(plan.fichaPath.lastIndexOf('/') + 1)
  const activities = activitiesOf(task)
  const acceptance =
    task.kind === 'verify'
      ? t('verifyAcceptance')
      : task.kind === 'document'
        ? t('documentAcceptance', { file })
        : t('acceptance', { text: task.acceptance })
  const squad =
    task.kind === 'verify'
      ? t('verifySquad')
      : task.kind === 'document'
        ? (task.assignee?.name ?? tPlan('capri'))
        : (task.squad?.name ?? t('noSquad'))
  return (
    <li
      className={cn(
        'flex gap-3 border-b border-divider px-3.5 py-2.5 last:border-b-0',
        task.kind === 'document' && 'bg-fill-1',
      )}
    >
      <span className="w-4 shrink-0 font-mono text-xs leading-sm text-text-muted">
        {task.n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm leading-sm font-semibold text-text">
          {task.title}
        </span>
        <span className="text-xs leading-xs text-text-muted">{acceptance}</span>
        {activities.length > 0 ? (
          <ActivityList
            n={task.n}
            activities={activities}
            queuedText="queuedLong"
            className="mt-1"
          />
        ) : null}
      </div>
      <span className="w-28 shrink-0 text-xs leading-sm font-semibold text-text">
        {squad}
      </span>
      <span className="w-16 shrink-0 text-right font-mono text-2xs leading-sm text-text-muted">
        {task.dependsOn.length > 0
          ? t('after', { list: task.dependsOn.join(', ') })
          : t('noDeps')}
      </span>
    </li>
  )
}
