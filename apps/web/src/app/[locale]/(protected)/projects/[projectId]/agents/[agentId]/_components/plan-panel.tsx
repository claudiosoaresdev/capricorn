'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { ChevronDown } from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { PlanView } from '@/lib/api/types'

import { CancelPlanButton } from './plan-cancel'
import {
  busyAgents,
  doneCount,
  isPlanFinished,
  isPlanStarting,
  layersOf,
  squadCount,
  startingTasks,
  usePlanFormat,
} from './plan-format'
import { PlanTaskCard } from './plan-task-card'

type PlanPanelProps = {
  /** Os planos da Diretoria no projeto (sem os substituídos), mais novo primeiro. */
  plans: PlanView[]
  selected: PlanView
  onSelect: (planId: string) => void
  companyId: string
  projectId: string
}

type Tone = 'live' | 'info' | 'warn' | 'danger' | 'muted'

const DOT: Record<Tone, string> = {
  live: 'bg-live',
  info: 'bg-info',
  warn: 'bg-warn',
  danger: 'bg-danger',
  muted: 'bg-text-muted',
}
const TEXT: Record<Tone, string> = {
  live: 'text-live-text',
  info: 'text-info',
  warn: 'text-warn-text',
  danger: 'text-danger-text',
  muted: 'text-text-muted',
}
const BAR: Record<Tone, string> = {
  live: '*:data-[slot=progress-indicator]:bg-live',
  info: '*:data-[slot=progress-indicator]:bg-live',
  warn: '*:data-[slot=progress-indicator]:bg-warn',
  danger: '*:data-[slot=progress-indicator]:bg-danger',
  muted: '*:data-[slot=progress-indicator]:bg-text-disabled',
}

/** Cabeçalho do plano: o status (com Sem líder / Sem revisor por cima do Trabalhando) e o detalhe. */
function useHeader(plan: PlanView): {
  tone: Tone
  label: string
  detail: string
} {
  const t = useTranslations('plan.panel')
  const fmt = usePlanFormat()
  const done = doneCount(plan)
  const total = plan.tasks.length
  const now = new Date().toISOString()
  switch (plan.status) {
    case 'awaiting_start':
      return {
        tone: 'info',
        label: t('status.awaiting_start'),
        detail: t('detail.awaiting_start', {
          tasks: total,
          squads: squadCount(plan),
        }),
      }
    case 'running': {
      const waiting = plan.tasks.find(
        (task) =>
          task.status === 'waiting_leader' ||
          task.status === 'waiting_reviewer',
      )
      if (waiting) {
        const key = waiting.status as 'waiting_leader' | 'waiting_reviewer'
        return {
          tone: 'warn',
          label: t(`status.${key}`),
          detail: t(`detail.${key}`, { n: waiting.n, done, total }),
        }
      }
      if (isPlanStarting(plan)) {
        const starting = startingTasks(plan).map((task) => task.n)
        return {
          tone: 'info',
          label: t('status.starting'),
          detail: t('detail.starting', {
            count: starting.length,
            list: fmt.list(starting),
          }),
        }
      }
      const elapsed = fmt.elapsed(plan.startedAt ?? plan.createdAt, now)
      return {
        tone: 'live',
        label: t('status.running'),
        detail:
          plan.working + plan.queued > 0
            ? t('detail.running', {
                working: plan.working,
                queued: plan.queued,
                elapsed,
              })
            : t('detail.runningIdle', { done, total, elapsed }),
      }
    }
    case 'paused':
      return {
        tone: 'warn',
        label: t('status.paused'),
        detail: t('detail.paused', {
          count: plan.tasks
            .flatMap((task) => [task, ...task.subtasks])
            .filter((task) => task.pausedApproval).length,
          done,
          total,
        }),
      }
    case 'failed':
      return {
        tone: 'danger',
        label: t('status.failed'),
        detail: t('detail.failed', {
          n:
            plan.tasks.find(
              (task) =>
                task.status === 'failed' ||
                task.subtasks.some((sub) => sub.status === 'failed'),
            )?.n ?? '',
          done,
          total,
        }),
      }
    case 'no_credit':
      return {
        tone: 'danger',
        label: t('status.no_credit'),
        detail: t('detail.no_credit', {
          squad:
            plan.tasks.find(
              (task) =>
                task.status === 'paused_no_credit' ||
                task.subtasks.some((sub) => sub.status === 'paused_no_credit'),
            )?.squad?.name ?? '',
          done,
          total,
        }),
      }
    case 'completed':
      return {
        tone: 'live',
        label: t('status.completed'),
        detail: t('detail.completed', {
          done,
          total,
          elapsed: fmt.elapsed(
            plan.startedAt ?? plan.createdAt,
            plan.finishedAt ?? now,
          ),
          cost: fmt.usd(plan.costUsd),
        }),
      }
    default:
      // cancelado (o painel não mostra os substituídos)
      return {
        tone: 'muted',
        label: t('status.cancelled'),
        detail: t('detail.cancelled', {
          done,
          total,
          time: fmt.time(plan.finishedAt ?? now),
        }),
      }
  }
}

/**
 * Painel à direita do chat da Capri, aba "Plano" (Paper "Agentes - Pedido à
 * Capri e plano"): "PLANOS DA DIRETORIA" com o seletor "{i} de {n} ▾", o
 * título, o status com o detalhe e a barra, a branch e o resumo, o grafo das
 * tarefas (camadas pela dependência, ligadas por traço) e, enquanto o plano
 * não terminou, o rodapé "Cancelar plano" com a confirmação (Task 17).
 */
export function PlanPanel({
  plans,
  selected: plan,
  onSelect,
  companyId,
  projectId,
}: PlanPanelProps) {
  const t = useTranslations('plan.panel')
  const header = useHeader(plan)
  const done = doneCount(plan)
  const total = plan.tasks.length
  const index = plans.findIndex((item) => item.id === plan.id) + 1
  // "Começando": as tarefas sem dependência vão para os líderes em instantes
  const starting = isPlanStarting(plan)
  const busy = busyAgents(plan)

  return (
    <aside
      aria-label={t('label')}
      className="flex h-full w-panel shrink-0 flex-col border-l border-border bg-surface max-lg:hidden"
    >
      <Tabs value="plan" className="flex min-h-0 flex-1 flex-col gap-0">
        <div className="flex h-14 shrink-0 items-center border-b border-divider px-3">
          <TabsList variant="nav" className="h-8 bg-transparent p-0">
            <TabsTrigger value="plan" className="h-8 gap-1.5 px-2.5">
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-live shadow-[0_0_5px_var(--color-live)]"
              />
              {t('tab')}
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent
          value="plan"
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
        >
          <div className="flex flex-col gap-4 p-5">
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs leading-xs font-semibold tracking-caps text-text-muted">
                  {t('eyebrow')}
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label={t('pickLabel')}
                    className="flex items-center gap-0.5 rounded-xs text-sm leading-sm font-medium text-text-muted"
                  >
                    {t('pick', { index, total: plans.length })}
                    <ChevronDown aria-hidden="true" className="size-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuRadioGroup
                      value={plan.id}
                      onValueChange={onSelect}
                    >
                      {plans.map((item) => (
                        <DropdownMenuRadioItem key={item.id} value={item.id}>
                          {item.title}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <h2 className="font-display text-xl leading-xl font-semibold text-text">
                {plan.title}
              </h2>
              <p className="flex items-center gap-2 text-sm leading-sm">
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    DOT[header.tone],
                  )}
                />
                <span className={cn('font-semibold', TEXT[header.tone])}>
                  {header.label}
                </span>
                <span className="font-medium text-text-muted">
                  {header.detail}
                </span>
              </p>
              <Progress
                value={total > 0 ? (done / total) * 100 : 0}
                aria-label={header.label}
                className={cn('bg-fill-2', BAR[header.tone])}
              />
              <p className="font-mono text-2xs leading-xs font-medium text-text-muted">
                {plan.branch}
              </p>
              <p className="font-mono text-2xs leading-xs font-medium break-all text-text-muted">
                {plan.worktreePath}
              </p>
              {plan.summary ? (
                <p className="text-md leading-md text-text">{plan.summary}</p>
              ) : null}
            </div>
            <ol
              aria-label={t('graph')}
              className="flex flex-col border-t border-divider pt-4"
            >
              {layersOf(plan.tasks).map((layer, depth) => (
                <li
                  key={layer[0]!.id}
                  aria-label={t('layer', { n: depth + 1 })}
                  className="flex flex-col"
                >
                  {depth > 0 ? (
                    <span
                      aria-hidden="true"
                      className="mx-auto h-6 border-l-[1.5px] border-dashed border-border-hover"
                    />
                  ) : null}
                  <ol className="flex flex-wrap justify-center gap-2.5">
                    {layer.map((task) => (
                      <li key={task.id}>
                        <PlanTaskCard
                          task={task}
                          starting={starting && task.dependsOn.length === 0}
                          busyAgents={busy}
                        />
                      </li>
                    ))}
                  </ol>
                </li>
              ))}
            </ol>
          </div>
        </TabsContent>
      </Tabs>
      {isPlanFinished(plan.status) ? null : (
        <footer className="flex shrink-0 justify-end border-t border-border px-5 py-3">
          <CancelPlanButton
            plan={plan}
            companyId={companyId}
            projectId={projectId}
          />
        </footer>
      )}
    </aside>
  )
}
