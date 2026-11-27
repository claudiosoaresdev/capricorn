'use client'

import { useState } from 'react'
import { useFormatter, useNow, useTranslations } from 'next-intl'

import { LightbulbIcon, MessageSquareIcon } from 'lucide-react'

import { LoadError } from '@/components/load-error'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Link } from '@/i18n/navigation'
import type {
  AgentDetail,
  AgentHistoryItem,
  AgentMemoryProfile,
} from '@/lib/api/types'

import { Eyebrow, SidePanel } from './profile-ui'

const SECTIONS = [
  'company',
  'people',
  'work',
] as const satisfies readonly (keyof AgentMemoryProfile)[]

/** A memória não tem nada em nenhuma das três seções. */
export const isMemoryEmpty = (profile: AgentMemoryProfile) =>
  SECTIONS.every((section) => profile[section].length === 0)

/** Estado das conversas do agente (`useAgentHistory`). */
export type HistoryState = {
  items: AgentHistoryItem[] | undefined
  isError: boolean
  retry: () => void
}

/** As três seções do perfil ("Sobre a empresa"…), com "Nada ainda." vazias. */
function ProfileSections({ profile }: { profile: AgentMemoryProfile }) {
  const t = useTranslations('agentProfile.memory')
  return (
    <>
      {SECTIONS.map((section) => (
        <section key={section} className="flex flex-col gap-2">
          <Eyebrow>{t(`sections.${section}`)}</Eyebrow>
          {profile[section].length > 0 ? (
            <ul className="flex flex-col text-sm leading-base font-medium text-text">
              {profile[section].map((item, index) => (
                <li key={index}>{`• ${item}`}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm leading-base font-medium text-text-placeholder">
              {t('nothing')}
            </p>
          )}
        </section>
      ))}
    </>
  )
}

/**
 * Painel "Memória · Perfil" da Visão geral: o que o agente aprendeu, quando
 * foi atualizado e "Ver memória completa" (abre a aba Memória).
 */
export function MemoryPanel({
  agent,
  onSeeAll,
}: {
  agent: AgentDetail
  onSeeAll: () => void
}) {
  const t = useTranslations('agentProfile.memory')
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })
  const { updatedAt } = agent.memory
  return (
    <SidePanel
      label={t('profileEyebrow')}
      aside={
        updatedAt
          ? t('updated', { ago: format.relativeTime(new Date(updatedAt), now) })
          : undefined
      }
      actions={
        <Button
          variant="outline"
          className="px-3 font-semibold"
          onClick={onSeeAll}
        >
          {t('seeAll')}
        </Button>
      }
    >
      <p className="text-sm font-medium text-text-muted">
        {t('intro', { name: agent.name })}
      </p>
      <ProfileSections profile={agent.memory.profile} />
    </SidePanel>
  )
}

/** Painel "Memória · Histórico" da aba Memória: as conversas do agente. */
export function HistoryPanel({
  agent,
  history,
}: {
  agent: AgentDetail
  history: HistoryState
}) {
  const t = useTranslations('agentProfile.memory')
  return (
    <SidePanel
      label={t('historyEyebrow')}
      aside={
        history.items
          ? t('historyCount', { count: history.items.length })
          : undefined
      }
    >
      <HistoryList agent={agent} history={history} />
    </SidePanel>
  )
}

/** Conversas (Paper "Memória · Histórico"): quem, onde, a última fala e quando. */
function HistoryList({
  agent,
  history,
}: {
  agent: AgentDetail
  history: HistoryState
}) {
  const t = useTranslations('agentProfile')
  const format = useFormatter()
  if (history.isError) {
    return (
      <LoadError
        message={t('memory.loadError')}
        retryLabel={t('retry')}
        onRetry={history.retry}
      />
    )
  }
  if (!history.items) return null
  if (history.items.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-text">
          {t('memory.historyEmptyTitle')}
        </p>
        <p className="text-sm font-medium text-text-muted">
          {t('memory.historyEmptyHint', { name: agent.name })}
        </p>
      </div>
    )
  }
  return (
    <ItemGroup className="-mt-3 gap-0">
      {history.items.map((item) => (
        <Item
          key={item.chatId}
          role="listitem"
          className="flex-nowrap gap-2.5 rounded-none border-0 border-b border-b-divider px-0 py-3"
        >
          <ItemMedia>
            <MessageSquareIcon
              aria-hidden="true"
              strokeWidth={1.4}
              className="size-3.5 text-text-muted"
            />
          </ItemMedia>
          <ItemContent className="min-w-0 gap-0">
            <ItemTitle className="text-sm font-semibold text-text">
              {t('memory.chatWith', {
                person: item.personName,
                project: item.projectName,
              })}
            </ItemTitle>
            <ItemDescription className="truncate text-xs font-medium text-text-muted">
              {item.lastMessage}
            </ItemDescription>
          </ItemContent>
          <ItemActions className="font-mono text-2xs text-text-muted">
            {format.dateTime(new Date(item.at), {
              day: '2-digit',
              month: '2-digit',
            })}
          </ItemActions>
        </Item>
      ))}
    </ItemGroup>
  )
}

type Layer = 'profile' | 'history'

/**
 * Aba "Memória" (Paper "Memória · Padrão" / "Vazia"): segmentos Perfil e
 * Histórico ("Busca no passado" fica para o marco 7). Sem nada guardado:
 * "{nome} ainda não guardou nada.".
 */
export function MemoryTab({
  agent,
  history,
  chatHref,
}: {
  agent: AgentDetail
  history: HistoryState
  chatHref: string | null
}) {
  const t = useTranslations('agentProfile')
  const [layer, setLayer] = useState<Layer>('profile')
  const { profile } = agent.memory

  let content
  if (layer === 'history') {
    content = <HistoryList agent={agent} history={history} />
  } else if (isMemoryEmpty(profile)) {
    content = (
      <Empty className="gap-3 rounded-lg border-[1.5px] border-border-hover px-8 py-12">
        <EmptyHeader className="max-w-[420px] gap-3">
          <EmptyMedia className="mb-0 size-12 rounded-lg bg-fill-1">
            <LightbulbIcon
              aria-hidden="true"
              strokeWidth={1.5}
              className="size-[22px] text-text-muted"
            />
          </EmptyMedia>
          <EmptyTitle className="font-display text-xl leading-xl font-bold text-text">
            {t('memory.emptyTitle', { name: agent.name })}
          </EmptyTitle>
          <EmptyDescription className="text-base font-medium text-text-muted">
            {t('memory.emptyDescription')}
          </EmptyDescription>
        </EmptyHeader>
        {chatHref ? (
          <EmptyContent className="mt-1">
            <Button className="px-3.5 font-semibold" asChild>
              <Link href={chatHref}>{t('chat', { name: agent.name })}</Link>
            </Button>
          </EmptyContent>
        ) : null}
      </Empty>
    )
  } else {
    content = (
      <div className="flex flex-col gap-5">
        <ProfileSections profile={profile} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <ToggleGroup
        type="single"
        spacing={0.5}
        aria-label={t('memory.layersLabel')}
        value={layer}
        // desmarcar o segmento atual não deixa a aba vazia
        onValueChange={(next) => {
          if (next) setLayer(next as Layer)
        }}
        className="rounded-sm bg-fill-1 p-0.5"
      >
        {(['profile', 'history'] as const).map((value) => (
          <ToggleGroupItem
            key={value}
            value={value}
            className="h-7 rounded-[5px] px-3 text-sm font-medium text-text-muted hover:bg-transparent hover:text-text data-[state=on]:bg-surface data-[state=on]:font-semibold data-[state=on]:text-text"
          >
            {t(`memory.${value}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {content}
    </div>
  )
}
