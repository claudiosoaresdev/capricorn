import type { StaticImageData } from 'next/image'

import {
  agentIcon,
  agentIconFor,
  type AgentIconScheme,
} from '@capricorn/design-tokens'
import face01a from '@capricorn/design-tokens/agent-icons/agente-01-a.svg'
import face01b from '@capricorn/design-tokens/agent-icons/agente-01-b.svg'
import face02a from '@capricorn/design-tokens/agent-icons/agente-02-a.svg'
import face02b from '@capricorn/design-tokens/agent-icons/agente-02-b.svg'
import face03a from '@capricorn/design-tokens/agent-icons/agente-03-a.svg'
import face03b from '@capricorn/design-tokens/agent-icons/agente-03-b.svg'
import face04a from '@capricorn/design-tokens/agent-icons/agente-04-a.svg'
import face04b from '@capricorn/design-tokens/agent-icons/agente-04-b.svg'
import face05a from '@capricorn/design-tokens/agent-icons/agente-05-a.svg'
import face05b from '@capricorn/design-tokens/agent-icons/agente-05-b.svg'
import face06a from '@capricorn/design-tokens/agent-icons/agente-06-a.svg'
import face06b from '@capricorn/design-tokens/agent-icons/agente-06-b.svg'
import face07a from '@capricorn/design-tokens/agent-icons/agente-07-a.svg'
import face07b from '@capricorn/design-tokens/agent-icons/agente-07-b.svg'
import face08a from '@capricorn/design-tokens/agent-icons/agente-08-a.svg'
import face08b from '@capricorn/design-tokens/agent-icons/agente-08-b.svg'
import face09a from '@capricorn/design-tokens/agent-icons/agente-09-a.svg'
import face09b from '@capricorn/design-tokens/agent-icons/agente-09-b.svg'
import face10a from '@capricorn/design-tokens/agent-icons/agente-10-a.svg'
import face10b from '@capricorn/design-tokens/agent-icons/agente-10-b.svg'
import face11a from '@capricorn/design-tokens/agent-icons/agente-11-a.svg'
import face11b from '@capricorn/design-tokens/agent-icons/agente-11-b.svg'
import face12a from '@capricorn/design-tokens/agent-icons/agente-12-a.svg'
import face12b from '@capricorn/design-tokens/agent-icons/agente-12-b.svg'
import face13a from '@capricorn/design-tokens/agent-icons/agente-13-a.svg'
import face13b from '@capricorn/design-tokens/agent-icons/agente-13-b.svg'
import face14a from '@capricorn/design-tokens/agent-icons/agente-14-a.svg'
import face14b from '@capricorn/design-tokens/agent-icons/agente-14-b.svg'
import face15a from '@capricorn/design-tokens/agent-icons/agente-15-a.svg'
import face15b from '@capricorn/design-tokens/agent-icons/agente-15-b.svg'
import face16a from '@capricorn/design-tokens/agent-icons/agente-16-a.svg'
import face16b from '@capricorn/design-tokens/agent-icons/agente-16-b.svg'

/**
 * URL de um asset importado: o Next entrega a imagem estática
 * (`{ src, width, height }`); o Vite (testes), a URL.
 */
export function assetUrl(asset: string | StaticImageData): string {
  return typeof asset === 'string' ? asset : asset.src
}

/** Os 32 rostos por arquivo (`agente-NN-a|b.svg`). */
const faces: Record<string, string | StaticImageData> = {
  'agente-01-a.svg': face01a,
  'agente-02-a.svg': face02a,
  'agente-03-a.svg': face03a,
  'agente-04-a.svg': face04a,
  'agente-05-a.svg': face05a,
  'agente-06-a.svg': face06a,
  'agente-07-a.svg': face07a,
  'agente-08-a.svg': face08a,
  'agente-09-a.svg': face09a,
  'agente-10-a.svg': face10a,
  'agente-11-a.svg': face11a,
  'agente-12-a.svg': face12a,
  'agente-13-a.svg': face13a,
  'agente-14-a.svg': face14a,
  'agente-15-a.svg': face15a,
  'agente-16-a.svg': face16a,
  'agente-01-b.svg': face01b,
  'agente-02-b.svg': face02b,
  'agente-03-b.svg': face03b,
  'agente-04-b.svg': face04b,
  'agente-05-b.svg': face05b,
  'agente-06-b.svg': face06b,
  'agente-07-b.svg': face07b,
  'agente-08-b.svg': face08b,
  'agente-09-b.svg': face09b,
  'agente-10-b.svg': face10b,
  'agente-11-b.svg': face11b,
  'agente-12-b.svg': face12b,
  'agente-13-b.svg': face13b,
  'agente-14-b.svg': face14b,
  'agente-15-b.svg': face15b,
  'agente-16-b.svg': face16b,
}

const fileSrc = (file: string) =>
  // os 32 arquivos estão no mapa (o spec confere)
  assetUrl(faces[file] as string | StaticImageData)

/** Rosto gravado na contratação (`iconFace` 1–16, `iconScheme` a|b). */
export function agentFaceFileSrc(
  face: number,
  scheme: AgentIconScheme,
): string {
  return fileSrc(agentIcon(face, scheme).file)
}

/**
 * Rosto do agente (sorteio estável pelo id, `agentIconFor`), para quando a
 * API não devolve o rosto gravado na contratação.
 */
export function agentFaceSrc(agentId: string): string {
  return fileSrc(agentIconFor(agentId).file)
}
