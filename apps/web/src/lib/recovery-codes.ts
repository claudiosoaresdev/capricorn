/** Conteúdo do "Baixar .txt" dos códigos de recuperação. */
export function recoveryCodesText(
  codes: string[],
  { title, note }: { title: string; note: string },
): string {
  return `${title}\n\n${codes.join('\n')}\n\n${note}\n`
}

/** Chave TOTP em grupos de 4 (Paper: "JBSW Y3DP EHPK 3PXP"). */
export function formatSecret(secret: string): string {
  return secret.match(/.{1,4}/g)?.join(' ') ?? secret
}
