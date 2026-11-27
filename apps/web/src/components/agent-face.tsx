import { cn } from 'cn'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { agentFaceSrc } from '@/lib/agent-faces'

type AgentFaceProps = {
  agentId: string
  /** Nome do agente: a inicial aparece enquanto o rosto carrega. */
  name: string
  className?: string
}

/**
 * Rosto do agente (ícones de `@capricorn/design-tokens`) num círculo sem anel
 * — a forma de 18 a 39 px (`agentIconShape`). Padrão 28 px, como no chat do
 * Paper.
 */
export function AgentFace({ agentId, name, className }: AgentFaceProps) {
  return (
    <Avatar variant="brand" className={cn('size-7 bg-text', className)}>
      <AvatarImage src={agentFaceSrc(agentId)} alt="" />
      <AvatarFallback className="text-xs">{name.slice(0, 1)}</AvatarFallback>
    </Avatar>
  )
}
