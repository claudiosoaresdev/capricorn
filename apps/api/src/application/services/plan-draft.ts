import {
  DOCUMENT_TASK_TITLE,
  FICHA_DIR,
  type PlanProposal,
  VERIFY_TASK_TITLE,
} from '@capricorn/agents'
import type { NewTask } from '@capricorn/database'

/**
 * As tarefas do rascunho: as de trabalho `1..k` como a Capri propôs; `verify` `k+1` depois das
 * pontas (tarefas de trabalho das quais nenhuma outra depende), com o aceite de cada uma
 * (`{n}. {título}: {aceite}`, uma por linha) para o revisor conferir; `document` `k+2` depois do
 * Verificar, com a ficha `{FICHA_DIR}/{slug}.md`.
 */
export function draftTasks(plan: PlanProposal, slug: string): NewTask[] {
  const k = plan.tasks.length
  const required = new Set(plan.tasks.flatMap((t) => t.dependsOn))
  const work: NewTask[] = plan.tasks.map((t) => ({
    n: t.n,
    kind: 'work',
    title: t.title,
    acceptance: t.acceptance,
    squadId: t.squadId,
    dependsOn: [...t.dependsOn],
  }))
  return [
    ...work,
    {
      n: k + 1,
      kind: 'verify',
      title: VERIFY_TASK_TITLE,
      acceptance: plan.tasks
        .map((t) => `${t.n}. ${t.title}: ${t.acceptance}`)
        .join('\n'),
      dependsOn: plan.tasks.map((t) => t.n).filter((n) => !required.has(n)),
    },
    {
      n: k + 2,
      kind: 'document',
      title: DOCUMENT_TASK_TITLE,
      acceptance: `Ficha ${fichaPathOf(slug)} escrita`,
      dependsOn: [k + 1],
    },
  ]
}

/** A ficha do plano: `docs/funcionalidades/{slug}.md` (o prompt do Documentar leva este caminho). */
export function fichaPathOf(slug: string): string {
  return `${FICHA_DIR}/${slug}.md`
}
