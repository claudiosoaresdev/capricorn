import { isAbsolute } from 'node:path'

import { z } from 'zod'

const projectSchema = z.object({
  projectId: z.string().min(1),
  companyId: z.string().min(1),
  // Absoluto aqui; que a pasta existe é checado pelo adapter (acesso a disco).
  path: z
    .string()
    .refine(
      (value) => isAbsolute(value),
      'O caminho do projeto deve ser absoluto',
    ),
})

const runnerConfigSchema = z.object({
  apiUrl: z.url(),
  runnerId: z.string().min(1),
  projects: z.array(projectSchema),
})

export type RunnerConfig = z.infer<typeof runnerConfigSchema>
export type RunnerProject = RunnerConfig['projects'][number]

export function parseRunnerConfig(raw: unknown): RunnerConfig {
  return runnerConfigSchema.parse(raw)
}
