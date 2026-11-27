import {
  type AgentRole,
  defaultModelFor,
  drawAgentIcon,
  drawAgentName,
  drawPersonality,
  type HireProposal,
  type Personality,
  reportSample,
  type Sector,
} from '@capricorn/agents'

import type { RandomPort } from '../ports/outbound/random.port.js'

/** Quem seria contratado: nome livre, rosto, personalidade e o modelo do recruta. */
export type HireCandidate = {
  name: string
  iconFace: number
  iconScheme: 'a' | 'b'
  /** `Pick` de tudo: o mesmo tipo, mas como objeto anônimo, que o JSON do banco aceita. */
  personality: Pick<Personality, keyof Personality>
  reportSample: string
  modelId: string
}

/**
 * O que fica gravado no pedido de contratação do Sua vez: o que o agente pediu, o candidato
 * sorteado na hora, a função como estava e o nome do squad (o existente ou o novo).
 */
export type HireApprovalPayload = {
  proposal: HireProposal
  candidate: HireCandidate
  role: { id: string; title: string; sector: Sector }
  squadName: string
}

/** Sorteia o candidato para a função; `taken` são os `nameKey` já usados na empresa. */
export function drawHireCandidate(
  taken: ReadonlySet<string>,
  random: RandomPort,
  role: AgentRole,
): HireCandidate {
  const name = drawAgentName(taken, random)
  const icon = drawAgentIcon(random)
  const personality = drawPersonality(random)
  return {
    name,
    iconFace: icon.face,
    iconScheme: icon.scheme,
    personality,
    reportSample: reportSample(personality, role),
    modelId: defaultModelFor('recruit'),
  }
}
