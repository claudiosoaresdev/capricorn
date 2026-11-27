'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { LoadError } from '@/components/load-error'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAgent } from '@/hooks/use-agent'
import { useAgentHistory } from '@/hooks/use-agent-history'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useCurrentProject } from '@/hooks/use-current-project'
import type { AgentDetail, CompanyMembership } from '@/lib/api/types'
import { agentChatHref } from '@/lib/company/paths'

import { EventsTab } from './events-tab'
import {
  HistoryPanel,
  type HistoryState,
  MemoryPanel,
  MemoryTab,
} from './memory'
import { OverviewTab } from './overview-tab'
import { PersonalityEditor } from './personality-editor'
import { ProfileHeader } from './profile-header'

const TABS = ['overview', 'memory', 'events'] as const
type Tab = (typeof TABS)[number]

/**
 * Ficha do agente (Paper AGT-03) da empresa em uso: carrega a ficha e as
 * conversas; enquanto isso, "Carregando a ficha…".
 */
export function AgentProfileView({ agentId }: { agentId: string }) {
  const t = useTranslations('agentProfile')
  const { company } = useCurrentCompany()
  const agent = useAgent(company?.companyId, agentId)

  if (agent.isError) {
    return (
      <div className="p-6">
        <LoadError
          message={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void agent.refetch()}
        />
      </div>
    )
  }
  if (!company || !agent.data) {
    return (
      <p
        role="status"
        className="flex items-center gap-2 p-6 text-sm text-text-muted"
      >
        <Spinner aria-hidden="true" />
        {t('loading')}
      </p>
    )
  }
  return <AgentProfile company={company} agent={agent.data} />
}

/**
 * A ficha: topo, abas (Visão geral, Memória, Histórico; Skills fica para o
 * marco 6) e o painel lateral — "Memória · Perfil" na Visão geral, "Editar
 * personalidade" ao editar e "Memória · Histórico" na aba Memória.
 */
function AgentProfile({
  company,
  agent,
}: {
  company: CompanyMembership
  agent: AgentDetail
}) {
  const t = useTranslations('agentProfile')
  const { companyId } = company
  const [tab, setTab] = useState<Tab>('overview')
  const [editing, setEditing] = useState(false)
  const historyQuery = useAgentHistory(companyId, agent.id)
  const history: HistoryState = {
    items: historyQuery.data,
    isError: historyQuery.isError,
    retry: () => void historyQuery.refetch(),
  }

  const currentProject = useCurrentProject().project
  // o chat abre no projeto da conversa mais recente, senão no projeto atual
  const projectId =
    historyQuery.data?.[0]?.projectId ?? currentProject?.id ?? null
  const chatHref = projectId ? agentChatHref(agent.id, projectId) : null

  let panel
  if (editing) {
    panel = (
      <PersonalityEditor
        companyId={companyId}
        agent={agent}
        onClose={() => setEditing(false)}
      />
    )
  } else if (tab === 'memory') {
    panel = <HistoryPanel agent={agent} history={history} />
  } else {
    panel = <MemoryPanel agent={agent} onSeeAll={() => setTab('memory')} />
  }

  return (
    <div className="flex min-h-[calc(100svh-3.5rem)] bg-surface max-lg:flex-col">
      <div className="flex min-w-0 flex-1 flex-col">
        <ProfileHeader
          companyId={companyId}
          agent={agent}
          chatHref={chatHref}
        />
        <Tabs
          value={tab}
          onValueChange={(value) => setTab(value as Tab)}
          className="flex-1 gap-0"
        >
          <TabsList
            variant="line"
            aria-label={t('tabsLabel')}
            className="h-auto! w-full justify-start gap-5 overflow-x-auto rounded-none border-b border-divider px-6 py-0 max-md:px-4"
          >
            {TABS.map((value) => (
              <TabsTrigger
                key={value}
                value={value}
                className="h-auto flex-none rounded-none border-0 border-b-2 border-transparent px-0 pt-0 pb-2 text-base font-medium text-text-muted after:hidden hover:text-text data-active:border-primary data-active:font-semibold data-active:text-text"
              >
                {t(`tabs.${value}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="overview" className="p-6 max-md:p-4">
            <OverviewTab
              companyId={companyId}
              agent={agent}
              editing={editing}
              onEdit={() => setEditing(true)}
            />
          </TabsContent>
          <TabsContent value="memory" className="p-6 max-md:p-4">
            <MemoryTab agent={agent} history={history} chatHref={chatHref} />
          </TabsContent>
          <TabsContent value="events" className="p-6 max-md:p-4">
            <EventsTab companyId={companyId} agentId={agent.id} />
          </TabsContent>
        </Tabs>
      </div>
      {panel}
    </div>
  )
}
