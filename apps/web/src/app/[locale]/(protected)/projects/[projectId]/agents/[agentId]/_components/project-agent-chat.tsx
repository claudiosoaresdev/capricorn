'use client'

import { useTranslations } from 'next-intl'

import { LoadError } from '@/components/load-error'
import { Spinner } from '@/components/ui/spinner'
import { useAgent } from '@/hooks/use-agent'
import { useCurrentCompany } from '@/hooks/use-current-company'

import { AgentChat } from './agent-chat'

/** Função da Capri (Diretoria): o chat dela ganha o plano. */
const CAPRI_ROLE_ID = 'board.director'

/**
 * Chat com o agente contratado: nome e rosto vêm da ficha
 * (`GET /companies/:companyId/agents/:agentId`) da empresa dona do projeto.
 */
export function ProjectAgentChat({
  projectId,
  agentId,
}: {
  projectId: string
  agentId: string
}) {
  const t = useTranslations('chat')
  const { company, companies } = useCurrentCompany()
  // a empresa dona do projeto; sem vínculo por projeto (dono/admin), a atual
  const companyId = (
    companies.find((c) => c.projectIds.includes(projectId)) ?? company
  )?.companyId
  const agent = useAgent(companyId, agentId)

  if (agent.isError) {
    return (
      <div className="p-6">
        <LoadError
          message={t('agentLoadError')}
          retryLabel={t('retry')}
          onRetry={() => void agent.refetch()}
        />
      </div>
    )
  }
  if (!agent.data) {
    return (
      <p
        role="status"
        className="flex items-center gap-2 p-6 text-sm text-text-muted"
      >
        <Spinner aria-hidden="true" />
        {t('agentLoading')}
      </p>
    )
  }
  return (
    <AgentChat
      projectId={projectId}
      agentId={agentId}
      agentName={agent.data.name}
      agentIcon={{ face: agent.data.iconFace, scheme: agent.data.iconScheme }}
      capri={agent.data.role?.id === CAPRI_ROLE_ID}
    />
  )
}
