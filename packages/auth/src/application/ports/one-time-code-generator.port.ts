/** Código numérico de 6 dígitos (com zeros à esquerda) para entrar por e-mail. */
export interface OneTimeCodeGenerator {
  generate(): string
}
