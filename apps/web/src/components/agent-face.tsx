import { cn } from 'cn'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { agentFaceFileSrc, agentFaceSrc } from '@/lib/agent-faces'
import type { AgentIconScheme } from '@/lib/api/types'

type AgentFaceProps = {
  agentId: string
  /** Nome do agente: a inicial aparece enquanto o rosto carrega. */
  name: string
  /** Rosto gravado na contratação; sem ele, o sorteio estável pelo id. */
  icon?: { face: number; scheme: AgentIconScheme }
  className?: string
}

/**
 * Rosto do agente (ícones de `@capricorn/design-tokens`) num círculo sem anel
 * — a forma de 18 a 39 px (`agentIconShape`). Padrão 28 px, como no chat do
 * Paper.
 */
export function AgentFace({ agentId, name, icon, className }: AgentFaceProps) {
  const src = icon
    ? agentFaceFileSrc(icon.face, icon.scheme)
    : agentFaceSrc(agentId)
  return (
    <Avatar variant="brand" className={cn('size-7 bg-text', className)}>
      <AvatarImage src={src} alt="" />
      <AvatarFallback className="text-xs">{name.slice(0, 1)}</AvatarFallback>
    </Avatar>
  )
}
