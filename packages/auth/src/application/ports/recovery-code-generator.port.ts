/** Códigos de recuperação legíveis, todos diferentes entre si. */
export interface RecoveryCodeGenerator {
  generate(count: number): string[]
}
