'use client'

import { useFormatter, useTranslations } from 'next-intl'

import { LoadError } from '@/components/load-error'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemTitle,
} from '@/components/ui/item'
import { useAgentEvents } from '@/hooks/use-agent-events'
import type { AgentEventItem } from '@/lib/api/types'

/** Texto de um campo do `metadata` (ou vazio). */
const field = (event: AgentEventItem, key: string) => {
  const value = event.metadata?.[key]
  return typeof value === 'string' ? value : ''
}

/**
 * Aba "Histórico": os eventos da ficha (`GET …/events`), do mais novo ao mais
 * antigo ("Contratado por…", "Personalidade alterada por…"). Sem pessoa
 * (sistema ou a Capri), quem fez é a Capri.
 */
export function EventsTab({
  companyId,
  agentId,
}: {
  companyId: string
  agentId: string
}) {
  const t = useTranslations('agentProfile')
  const format = useFormatter()
  const events = useAgentEvents(companyId, agentId)

  if (events.isError) {
    return (
      <LoadError
        message={t('events.loadError')}
        retryLabel={t('retry')}
        onRetry={() => void events.refetch()}
      />
    )
  }
  if (!events.data) return null
  if (events.data.length === 0) {
    return (
      <p className="text-sm font-medium text-text-muted">{t('events.empty')}</p>
    )
  }

  const describe = (event: AgentEventItem) => {
    const actor = event.actorName ?? t('capri')
    switch (event.action) {
      case 'agent.hired':
        return t('events.hired', { actor })
      case 'agent.renamed':
        return t('events.renamed', {
          actor,
          from: field(event, 'from'),
          to: field(event, 'to'),
        })
      case 'agent.personality_changed':
        return t('events.personality', { actor })
      case 'agent.model_changed':
        return t('events.model', { actor, to: field(event, 'to') })
      default:
        return t('events.other', { actor, action: event.action })
    }
  }

  return (
    <ItemGroup className="gap-0">
      {events.data.map((event, index) => (
        <Item
          key={`${event.at}-${index}`}
          role="listitem"
          className="flex-nowrap gap-3 rounded-none border-0 border-t border-t-divider px-0 py-3"
        >
          <ItemContent>
            <ItemTitle className="text-sm font-semibold text-text">
              {describe(event)}
            </ItemTitle>
          </ItemContent>
          <ItemActions className="font-mono text-2xs text-text-muted">
            {format.dateTime(new Date(event.at), {
              day: '2-digit',
              month: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </ItemActions>
        </Item>
      ))}
    </ItemGroup>
  )
}
