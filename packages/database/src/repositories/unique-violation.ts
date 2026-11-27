import { Prisma } from '../generated/client.ts'

/**
 * `true` quando o erro é a violação do índice único `constraint` (ex.: `Agent_companyId_nameKey_key`).
 * Com o driver adapter, o nome do índice vem em `meta.driverAdapterError.cause.constraint.index`.
 */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta).includes(`"${constraint}"`)
  )
}
