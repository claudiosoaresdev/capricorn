/**
 * Os enums do Prisma são os valores do domínio em maiúsculas (`OWNER` ↔ `owner`,
 * `EMAIL_VERIFICATION` ↔ `email_verification`). Os tipos garantem o par certo nos dois sentidos.
 */
export function toPrismaEnum<T extends string>(value: T): Uppercase<T> {
  return value.toUpperCase() as Uppercase<T>
}

export function fromPrismaEnum<T extends string>(value: T): Lowercase<T> {
  return value.toLowerCase() as Lowercase<T>
}
