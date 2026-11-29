'use client'

import { Fragment, useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { ChevronDown, X } from 'lucide-react'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCancelPlan } from '@/hooks/use-plan-actions'
import { errorMessageKey } from '@/lib/api/errors'
import type { PlanView } from '@/lib/api/types'

import {
  activity,
  doneCount,
  isPlanFinished,
  layersOf,
  runningCount,
  squadCount,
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
      return {
        tone: 'live',
        label: t('status.running'),
        detail: t('detail.running', {
          done,
          total,
          ...activity(plan),
          elapsed: fmt.elapsed(plan.startedAt ?? plan.createdAt, now),
        }),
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
  const common = useTranslations('common')
  const header = useHeader(plan)
  const [confirming, setConfirming] = useState(false)
  const cancel = useCancelPlan(companyId, projectId)
  const done = doneCount(plan)
  const total = plan.tasks.length
  const index = plans.findIndex((item) => item.id === plan.id) + 1

  const onCancel = () =>
    cancel.mutate(plan.id, {
      onSuccess: () => setConfirming(false),
      onError: (error) => {
        setConfirming(false)
        toast.error(common(errorMessageKey(error)))
      },
    })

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
        <TabsContent value="plan" className="min-h-0 flex-1 overflow-y-auto">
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
              {plan.summary ? (
                <p className="text-md leading-md text-text">{plan.summary}</p>
              ) : null}
            </div>
            <div className="flex flex-col border-t border-divider pt-4">
              {layersOf(plan.tasks).map((layer, depth) => (
                <Fragment key={layer[0]!.id}>
                  {depth > 0 ? (
                    <span
                      aria-hidden="true"
                      className="mx-auto h-6 border-l-[1.5px] border-dashed border-border-hover"
                    />
                  ) : null}
                  <div className="flex flex-wrap justify-center gap-2.5">
                    {layer.map((task) => (
                      <PlanTaskCard key={task.id} task={task} />
                    ))}
                  </div>
                </Fragment>
              ))}
            </div>
          </div>
        </TabsContent>
      </Tabs>
      {isPlanFinished(plan.status) ? null : (
        <footer className="flex shrink-0 justify-end border-t border-border px-5 py-3">
          <Button
            variant="destructive-outline"
            className="h-8 gap-1.5 px-3"
            onClick={() => setConfirming(true)}
          >
            <X aria-hidden="true" className="size-3.5" />
            {t('cancel')}
          </Button>
        </footer>
      )}
      <AlertDialog
        open={confirming}
        onOpenChange={(open) => !cancel.isPending && setConfirming(open)}
      >
        <AlertDialogContent className="gap-4 rounded-lg p-6 sm:max-w-[440px]">
          <AlertDialogHeader className="gap-2 text-left">
            <AlertDialogTitle className="font-display text-xl leading-xl font-semibold">
              {t('confirm.title', { title: plan.title })}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base leading-base text-text-muted">
              {t('confirm.description', { runs: runningCount(plan) })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-1 rounded-sm bg-fill-1 px-3 py-2.5">
            <span className="text-xs leading-xs font-semibold tracking-caps text-text-muted">
              {t('confirm.keepsEyebrow')}
            </span>
            <span className="text-sm leading-sm font-medium text-text">
              {t('confirm.keeps')}
            </span>
            <span className="font-mono text-2xs leading-2xs text-text-muted">
              {t('confirm.branch', { branch: plan.branch, done, total })}
            </span>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel
              className="h-9 font-semibold"
              disabled={cancel.isPending}
            >
              {t('confirm.back')}
            </AlertDialogCancel>
            <Button
              variant="destructive"
              className="h-9 font-semibold"
              disabled={cancel.isPending}
              onClick={onCancel}
            >
              {cancel.isPending ? t('confirm.pending') : t('confirm.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </aside>
  )
}
