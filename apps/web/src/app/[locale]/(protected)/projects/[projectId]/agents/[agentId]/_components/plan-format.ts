'use client'

import { useFormatter, useTranslations } from 'next-intl'

import type {
  PlanAgent,
  PlanStatus,
  PlanTask,
  PlanTaskActivity,
  PlanTaskStatus,
  PlanView,
} from '@/lib/api/types'

/** Plano que não muda mais (sem "Cancelar plano", sem passos a destravar). */
export const isPlanFinished = (status: PlanStatus) =>
  status === 'completed' || status === 'cancelled' || status === 'replaced'

/** Plano que começou e ainda não acabou ("trabalhando" no menu). */
export const isPlanActive = (status: PlanStatus) =>
  status === 'running' || status === 'paused' || status === 'no_credit'

const ACTIVE_TASK: ReadonlySet<PlanTaskStatus> = new Set([
  'distributing',
  'working',
  'reviewing',
])

/** Tarefa com execução agora (na fila ou rodando). */
export const isTaskActive = (task: PlanTask) => ACTIVE_TASK.has(task.status)

/** Tarefas prontas (só as de cima: trabalho, Verificar e Documentar). */
export const doneCount = (plan: PlanView) =>
  plan.tasks.filter((task) => task.status === 'done').length

/** Squads do plano como no Paper: os das tarefas de trabalho e a Qualidade (Verificar). */
export function squadCount(plan: PlanView) {
  const squads = new Set(
    plan.tasks.flatMap((task) =>
      task.kind === 'work' && task.squad ? [task.squad.id] : [],
    ),
  )
  return squads.size + (plan.tasks.some((t) => t.kind === 'verify') ? 1 : 0)
}

/** Tarefas e subtarefas, a mãe antes das filhas. */
export const allTasks = (plan: PlanView) =>
  plan.tasks.flatMap((task) => [task, ...task.subtasks])

/** Quem faz o passo: o líder (trabalho), o revisor (Verificar), quem faz (subtarefa e Documentar). */
export function agentOf(task: PlanTask): PlanAgent | null {
  if (task.kind === 'verify') return task.verifier
  if (task.kind === 'work') return task.leader ?? task.assignee
  return task.assignee
}

/** Execuções que param ao cancelar: as tarefas e subtarefas com execução agora. */
export const runningCount = (plan: PlanView) =>
  allTasks(plan).filter(isTaskActive).length

/** O que os agentes fazem agora na tarefa: a dela e a das subtarefas da rodada. */
export const activitiesOf = (task: PlanTask): PlanTaskActivity[] =>
  [task, ...task.subtasks].flatMap((step) =>
    step.activity ? [step.activity] : [],
  )

/** Tarefa de cima que ainda não começou ("Começando" só com todas assim). */
const NOT_STARTED: ReadonlySet<PlanTaskStatus> = new Set([
  'pending',
  'waiting_leader',
  'waiting_reviewer',
])

/**
 * "Começando" (Paper "Plano · Iniciado · Começando"): o plano rodando antes
 * de qualquer agente pegar a primeira tarefa. Toda tarefa de cima ainda
 * esperando e ninguém com execução: um intervalo entre execuções (líder
 * distribuindo, tarefa pronta) mostra o status real.
 */
export const isPlanStarting = (plan: PlanView) =>
  plan.status === 'running' &&
  plan.working === 0 &&
  plan.queued === 0 &&
  plan.tasks.every((task) => NOT_STARTED.has(task.status)) &&
  allTasks(plan).every((task) => task.activity === null)

/** Agentes trabalhando agora em alguma tarefa do plano (o na fila deles espera isso acabar). */
export const busyAgents = (plan: PlanView): ReadonlySet<string> =>
  new Set(
    allTasks(plan).flatMap((task) =>
      task.activity?.state === 'working' ? [task.activity.agentId] : [],
    ),
  )

/** As tarefas que os líderes recebem ao começar: as sem dependência. */
export const startingTasks = (plan: PlanView) =>
  plan.tasks.filter((task) => task.dependsOn.length === 0)

/**
 * Camadas do grafo: a tarefa fica uma camada abaixo da dependência mais
 * funda (as sem dependência na primeira). A API garante dependências só para
 * trás, então a ordem por `n` resolve tudo numa passada.
 */
export function layersOf(tasks: PlanTask[]): PlanTask[][] {
  const depth = new Map<number, number>()
  const layers: PlanTask[][] = []
  for (const task of [...tasks].sort((a, b) => a.n - b.n)) {
    const level = Math.max(
      0,
      ...task.dependsOn.map((n) => (depth.get(n) ?? -1) + 1),
    )
    depth.set(task.n, level)
    ;(layers[level] ??= []).push(task)
  }
  return layers
}

const twoDigits = (value: number) => String(value).padStart(2, '0')

/** Horas, dinheiro e durações dos textos do plano. */
export function usePlanFormat() {
  const t = useTranslations('plan')
  const format = useFormatter()
  return {
    /** "18h20". */
    time: (iso: string) => {
      const date = new Date(iso)
      return t('time', {
        hour: twoDigits(date.getHours()),
        minute: twoDigits(date.getMinutes()),
      })
    },
    /** "3,80" (sem o "US$"). */
    usd: (value: number) =>
      format.number(value, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    /** "14m 08s" até uma hora; depois "1h 25m". */
    elapsed: (from: string, to: string) => {
      const seconds = Math.max(
        0,
        Math.floor((Date.parse(to) - Date.parse(from)) / 1000),
      )
      const hours = Math.floor(seconds / 3600)
      const minutes = Math.floor((seconds % 3600) / 60)
      return hours > 0
        ? `${hours}h ${twoDigits(minutes)}m`
        : `${minutes}m ${twoDigits(seconds % 60)}s`
    },
    /** "1 e 2", "1, 2 e 3". */
    list: (numbers: number[]) =>
      format.list(numbers.map(String), { type: 'conjunction' }),
  }
}
