import type { StandardSchemaV1 } from '@t3-oss/env-core'

const nameOf = (issue: StandardSchemaV1.Issue): string =>
  (issue.path ?? [])
    .map((part) => String(typeof part === 'object' ? part.key : part))
    .join('.')

/**
 * `onValidationError` do t3: lança um erro com os nomes das variáveis
 * inválidas e o motivo de cada uma (sem os valores, que podem ser segredos).
 */
export function invalidEnv(issues: readonly StandardSchemaV1.Issue[]): never {
  const names = [...new Set(issues.map(nameOf))]
  const reasons = issues.map((issue) => `- ${nameOf(issue)}: ${issue.message}`)
  throw new Error(
    [`Variáveis de ambiente inválidas: ${names.join(', ')}`, ...reasons].join(
      '\n',
    ),
  )
}
