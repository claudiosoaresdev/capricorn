'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { AgentActivity, TypingDots } from '@/components/agent-activity'
import { AgentFace } from '@/components/agent-face'
import type { FeedResponding } from '@/lib/api/types'

/**
 * Quem vai responder, sob o último post (Paper "Agente respondendo" e
 * "Resposta na fila"): respondendo, o rosto, "{agente} está respondendo" com
 * os três pontos e a ferramenta; na fila ou esperando a menção, o rosto
 * apagado e "{agente} vai responder quando terminar o que está fazendo".
 */
export function FeedRespondingList({ items }: { items: FeedResponding[] }) {
  const t = useTranslations('feed.responding')
  if (items.length === 0) return null
  const strong = (chunks: ReactNode) => (
    <strong className="font-display font-semibold text-text">{chunks}</strong>
  )
  return (
    <ul aria-label={t('label')} className="flex flex-col gap-3">
      {items.map((item) => {
        const working = item.state === 'working'
        return (
          <li key={item.agentId} className="flex items-start gap-2.5">
            {/* o nome vem logo ao lado: o rosto é só imagem */}
            <AgentFace
              agentId={item.agentId}
              name=""
              className={cn('size-7 shrink-0', !working && 'opacity-50')}
            />
            <div className="flex min-w-0 flex-col gap-1 pt-1">
              <p className="flex flex-wrap items-center gap-2 text-sm leading-sm text-text-muted">
                <span>
                  {t.rich(working ? 'working' : 'waiting', {
                    agent: item.agentName,
                    strong,
                  })}
                </span>
                {working ? <TypingDots /> : null}
              </p>
              {working && item.summary ? (
                <AgentActivity
                  state="working"
                  summary={item.summary}
                  fallback=""
                />
              ) : null}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
