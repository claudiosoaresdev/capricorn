import { capDeviceName, defaultDeviceName } from './device-name'

/**
 * Nome do aparelho para a API: o que o navegador mandou (sem espaços nas
 * pontas, até 40 caracteres) ou, sem ele, o derivado do User-Agent.
 */
export function deviceNameFor(
  sent: string | undefined,
  userAgent: string | null,
): string {
  return capDeviceName(sent ?? '') || defaultDeviceName(userAgent)
}
