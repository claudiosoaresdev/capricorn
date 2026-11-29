'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { ArrowRight, Check, Info } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import { RankBars } from '@/components/agent-rank'
import { Badge } from '@/components/ui/badge'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'
import type { FeedPost as FeedPostView, PlanTaskStatus } from '@/lib/api/types'

const twoDigits = (value: number) => String(value).padStart(2, '0')

/** Hora local do post como no Paper ("18h24"). */
export function useFeedTime() {
  const t = useTranslations('feed')
  return (iso: string) => {
    const date = new Date(iso)
    return t('time', {
      hour: twoDigits(date.getHours()),
      minute: twoDigits(date.getMinutes()),
    })
  }
}

type Tone = 'live' | 'info' | 'warn' | 'danger' | 'muted'

/** Cor do status da tarefa (as mesmas dos cartões do plano). */
const STATUS_TONE: Record<PlanTaskStatus, Tone> = {
  pending: 'info',
  distributing: 'info',
  working: 'live',
  reviewing: 'live',
  done: 'live',
  waiting_leader: 'warn',
  waiting_reviewer: 'warn',
  paused_no_approval: 'warn',
  paused_no_credit: 'danger',
  failed: 'danger',
  cancelled: 'muted',
}

const TONE_TEXT: Record<Tone, string> = {
  live: 'text-live-text',
  info: 'text-info',
  warn: 'text-warn-text',
  danger: 'text-danger-text',
  muted: 'text-text-muted',
}

const TONE_CHIP: Record<Tone, string> = {
  live: 'bg-live-bg',
  info: 'bg-info-bg',
  warn: 'bg-warn-bg',
  danger: 'bg-danger-bg',
  muted: 'bg-fill-2',
}

const TONE_DOT: Record<Tone, string> = {
  live: 'bg-live',
  info: 'bg-info',
  warn: 'bg-warn',
  danger: 'bg-danger',
  muted: 'bg-text-muted',
}

/** Cor do texto do status (a linha da thread na lista). */
export const statusTextClass = (status: PlanTaskStatus) =>
  TONE_TEXT[STATUS_TONE[status]]

/** Selo do status da tarefa (Paper: 22px, ponto de 6px, xs 600). */
export function TaskStatusChip({ status }: { status: PlanTaskStatus }) {
  const t = useTranslations('feed.status')
  const tone = STATUS_TONE[status]
  return (
    <Badge
      variant="muted"
      shape="tag"
      className={cn(
        'h-5.5 gap-1.5 px-2 text-xs leading-xs',
        TONE_CHIP[tone],
        TONE_TEXT[tone],
      )}
    >
      <span
        aria-hidden="true"
        className={cn('size-1.5 rounded-full', TONE_DOT[tone])}
      />
      {t(status)}
    </Badge>
  )
}

/** Divide o texto e destaca cada `@Nome` (primary-text 600). */
export function withMentions(text: string): ReactNode[] {
  return text.split(/(@[\p{L}\p{N}_-]+)/u).map((part, index) =>
    part.startsWith('@') ? (
      <span key={index} className="font-semibold text-primary-text">
        {part}
      </span>
    ) : (
      part
    ),
  )
}

/**
 * Aviso sob o post de pessoa sem menção (Paper "Post sem menção"): ícone de
 * info, "Nenhum agente foi chamado…" e o link "Chamar @{agente}".
 */
function NoMentionNote({
  agent,
  onCall,
}: {
  agent?: string
  onCall?: (agent: string) => void
}) {
  const t = useTranslations('feed.post')
  return (
    <p className="flex flex-wrap items-center justify-end gap-1.5 text-xs leading-xs font-medium text-text-muted">
      <Info aria-hidden="true" strokeWidth={1.8} className="size-3 shrink-0" />
      <span>{t('noMention')}</span>
      {agent && onCall ? (
        <Button
          variant="link"
          size="inline"
          onClick={() => onCall(agent)}
          className="text-xs leading-xs"
        >
          {t('call', { agent })}
        </Button>
      ) : null}
    </p>
  )
}

type FeedPostProps = {
  post: FeedPostView
  projectId: string
  /** Agentes que a menção deste post (enviado agora) chamou. */
  mentioned?: string[]
  /** Quem lê: o post dele mostra "Você" no lugar do nome. */
  meId?: string
  /**
   * O post (enviado agora) não chamou ninguém: o aviso "Nenhum agente foi
   * chamado" e, com `agent`, "Chamar @{agente}".
   */
  noMention?: { agent?: string; onCall?: (agent: string) => void }
}

/**
 * Um post do feed (Paper "Thread de tarefa · Padrão"): `system` e `handoff`
 * são linhas; `message`, `decision` e `report` têm rosto, nome, rank e hora
 * (com os selos "Decisão" e "Relato ao líder"); `help_request` tem fundo info,
 * "Pedido de ajuda → {squad}" e "Quem decide é o líder do {squad}."; `approval`
 * leva à Sua vez do projeto. O post de pessoa fica à direita, em balão
 * ("Você" no de quem lê).
 */
export function FeedPost({
  post,
  projectId,
  mentioned = [],
  meId,
  noMention,
}: FeedPostProps) {
  const t = useTranslations('feed.post')
  const timeOf = useFeedTime()
  const time = timeOf(post.createdAt)
  const { author } = post

  if (post.type === 'system' || author.kind === 'system') {
    return (
      <p className="text-center text-sm leading-sm font-medium text-text-muted">
        {post.text} · {time}
      </p>
    )
  }

  if (post.type === 'handoff') {
    return (
      <p className="flex items-center gap-2 pl-10 text-sm leading-sm text-text-muted max-md:pl-0">
        <ArrowRight
          aria-hidden="true"
          strokeWidth={1.6}
          className="size-3.5 shrink-0"
        />
        <span>
          {post.text} · {time}
        </span>
      </p>
    )
  }

  if (post.type === 'approval') {
    return (
      <div className="pl-10 max-md:pl-0">
        <div className="flex items-center gap-2.5 rounded-md border border-border px-3 py-2.5">
          <Badge
            variant="muted"
            shape="tag"
            className="h-5.5 gap-1.5 bg-primary-bg px-2 text-xs leading-xs text-primary-text"
          >
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full bg-primary"
            />
            {t('approval')}
          </Badge>
          <p className="min-w-0 flex-1 text-sm leading-sm text-text">
            {post.text}
          </p>
          <Link
            href={`/approvals?projectId=${encodeURIComponent(projectId)}${
              post.approvalId
                ? `&approval=${encodeURIComponent(post.approvalId)}`
                : ''
            }`}
            className="shrink-0 text-xs leading-xs font-semibold text-primary-text hover:underline"
          >
            {t('openApproval')}
          </Link>
        </div>
      </div>
    )
  }

  if (author.kind === 'person') {
    return (
      <div className="flex flex-col items-end gap-1.5">
        <p className="flex items-center gap-2">
          <span className="font-mono text-2xs leading-2xs text-text-muted">
            {time}
          </span>
          <span className="text-sm leading-sm font-semibold text-text">
            {meId !== undefined && author.userId === meId
              ? t('you')
              : author.name}
          </span>
        </p>
        <Bubble variant="secondary" align="end" className="max-w-[460px]">
          <BubbleContent className="rounded-t-md rounded-br-xs rounded-bl-md px-3.5 py-2.5 text-md leading-md whitespace-pre-wrap text-text">
            {withMentions(post.text)}
          </BubbleContent>
        </Bubble>
        {mentioned.map((agent) => (
          <p
            key={agent}
            className="flex items-center gap-1.5 text-xs leading-xs font-medium text-text-muted"
          >
            <Check
              aria-hidden="true"
              strokeWidth={1.8}
              className="size-3 text-live-text"
            />
            <span>
              {t.rich('mentioned', {
                agent,
                strong: (chunks) => (
                  <strong className="font-semibold text-text">{chunks}</strong>
                ),
              })}
            </span>
          </p>
        ))}
        {noMention ? <NoMentionNote {...noMention} /> : null}
      </div>
    )
  }

  const agent = author.agent
  const name = agent?.name ?? t('goneAgent')
  const helpRequest = post.type === 'help_request'
  const squad = post.targetSquad?.name

  return (
    <div className="flex gap-3">
      {agent ? (
        <AgentFace
          agentId={agent.id}
          name={agent.name}
          icon={{ face: agent.iconFace, scheme: agent.iconScheme }}
          className="shrink-0"
        />
      ) : (
        <span
          aria-hidden="true"
          className="size-7 shrink-0 rounded-full bg-fill-2"
        />
      )}
      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col gap-1',
          helpRequest &&
            'gap-2 rounded-md border border-info-bg bg-info-bg px-3.5 py-3',
        )}
      >
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-display text-base leading-sm font-semibold text-text">
            {name}
          </span>
          {agent && !helpRequest ? <RankBars rank={agent.rank} /> : null}
          {helpRequest ? (
            <Badge
              variant="muted"
              shape="tag"
              className="h-5 bg-surface px-2 text-xs leading-xs text-info"
            >
              {squad ? t('helpRequest', { squad }) : t('helpRequestNoSquad')}
            </Badge>
          ) : null}
          {post.type === 'decision' ? (
            <Badge
              variant="muted"
              shape="tag"
              className="h-5 bg-text px-2 text-xs leading-xs text-on-dark"
            >
              {t('decision')}
            </Badge>
          ) : null}
          {post.type === 'report' ? (
            <Badge
              variant="muted"
              shape="tag"
              className="h-5 bg-fill-2 px-2 text-xs leading-xs text-text"
            >
              {t('report')}
            </Badge>
          ) : null}
          <span
            className={cn(
              'font-mono text-2xs leading-2xs text-text-muted',
              helpRequest && 'ml-auto',
            )}
          >
            {time}
          </span>
        </p>
        <p className="text-md leading-md whitespace-pre-wrap text-text">
          {withMentions(post.text)}
        </p>
        {helpRequest && squad ? (
          <p className="text-xs leading-xs font-medium text-text-muted">
            {t('whoDecides', { squad })}
          </p>
        ) : null}
      </div>
    </div>
  )
}
