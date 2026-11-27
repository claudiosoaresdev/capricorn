'use client'

import { useDeferredValue, useState } from 'react'
import { useTranslations } from 'next-intl'

import { Check, CircleAlert } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import { FormAlert } from '@/components/form-alert'
import { Markdown } from '@/components/markdown'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Button } from '@/components/ui/button'
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageHeader,
} from '@/components/ui/message'
import { Spinner } from '@/components/ui/spinner'
import type { RunTool } from '@/hooks/use-run-stream'
import type { AgentIconScheme } from '@/lib/api/types'
import { type AgentReply, toolLabel } from '@/lib/chat/agent-reply'
import { copyText } from '@/lib/clipboard'

type AgentReplyBlockProps = {
  agentId: string
  agentName: string
  /** Rosto gravado na contratação (sem ele, o sorteio estável pelo id). */
  agentIcon?: { face: number; scheme: AgentIconScheme }
  /** Hora já formatada ("18h20"). */
  time: string
  reply: AgentReply
  tools: RunTool[]
  /** Respondendo agora: a última ferramenta gira e o texto ganha o cursor. */
  live: boolean
  /** "Tentar de novo" do cartão de login (manda a pergunta de novo). */
  onRetry?: () => void
}

/**
 * Mensagem do agente (Paper: "Mensagem da Capri"): rosto, nome e hora;
 * ferramentas como linhas discretas acima do texto (a da vez gira, as
 * prontas ganham check) e a resposta — ou o cartão de login, o erro do
 * runner, a nota de "Parar".
 */
export function AgentReplyBlock({
  agentId,
  agentName,
  agentIcon,
  time,
  reply,
  tools,
  live,
  onRetry,
}: AgentReplyBlockProps) {
  const t = useTranslations('chat')
  const state = live
    ? t('replying')
    : reply.kind === 'stopped'
      ? t('stopped')
      : reply.kind === 'text'
        ? null
        : t('failed')

  return (
    <Message className="gap-3">
      <MessageAvatar className="min-w-7 self-start bg-transparent">
        <AgentFace agentId={agentId} name={agentName} icon={agentIcon} />
      </MessageAvatar>
      <MessageContent className="gap-1.5">
        <MessageHeader className="gap-2 px-0">
          <span className="font-display text-base leading-sm font-semibold text-text">
            {agentName}
          </span>
          <span className="font-mono text-2xs font-normal text-text-muted">
            {state ? `${time} · ${state}` : time}
          </span>
        </MessageHeader>
        {tools.length > 0 ? (
          <ToolLines
            tools={tools}
            live={live}
            stopped={reply.kind === 'stopped'}
          />
        ) : null}
        <ReplyBody
          reply={reply}
          live={live}
          agentName={agentName}
          onRetry={onRetry}
        />
      </MessageContent>
    </Message>
  )
}

function ToolLines({
  tools,
  live,
  stopped,
}: {
  tools: RunTool[]
  live: boolean
  stopped: boolean
}) {
  const t = useTranslations('chat')
  const last = tools.length - 1
  return (
    <ul className="flex flex-col gap-1.5 border-l-2 border-divider pt-1 pb-1.5 pl-3 max-md:pl-2.5">
      {tools.map((tool, index) => {
        const current = index === last && (live || stopped)
        const { verb, target } = toolLabel(tool.summary)
        return (
          <li key={index} className="flex min-w-0 items-center gap-2">
            {current ? (
              <Spinner
                aria-hidden="true"
                className={
                  stopped
                    ? 'size-3.5 animate-none text-live-text opacity-40'
                    : 'size-3.5 text-live-text'
                }
              />
            ) : (
              <Check
                aria-hidden="true"
                strokeWidth={1.8}
                className="size-3.5 shrink-0 text-live-text"
              />
            )}
            <span
              className={
                current
                  ? 'shrink-0 text-sm font-semibold text-text'
                  : 'shrink-0 text-sm text-text-muted'
              }
            >
              {current && stopped ? t('stoppedAt') : verb}
            </span>
            {target ? (
              <span className="truncate font-mono text-xs text-text">
                {target}
              </span>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * A resposta em markdown. Respondendo, o texto passa por `useDeferredValue`:
 * cada `run.delta` reparsearia a mensagem inteira, e assim os parses se
 * juntam quando chegam rápido. O cursor é um span à parte, fora da árvore
 * de acessibilidade (cai na própria linha depois de bloco, lista ou tabela).
 */
function ReplyText({ text, live }: { text: string; live: boolean }) {
  const deferred = useDeferredValue(text)
  const shown = live ? deferred : text
  if (text === '' && !live) return null
  return (
    <Bubble variant="ghost" className="w-full">
      <BubbleContent
        data-live={live || undefined}
        className="w-full text-md leading-lg text-text max-md:leading-md"
      >
        {shown === '' ? null : <Markdown>{shown}</Markdown>}
        {live ? (
          <span aria-hidden="true" className="text-primary">
            ▍
          </span>
        ) : null}
      </BubbleContent>
    </Bubble>
  )
}

function ReplyBody({
  reply,
  live,
  agentName,
  onRetry,
}: {
  reply: AgentReply
  live: boolean
  agentName: string
  onRetry?: () => void
}) {
  const t = useTranslations('chat')
  switch (reply.kind) {
    case 'text':
      return <ReplyText text={reply.text} live={live} />
    case 'stopped':
      return (
        <>
          <ReplyText text={reply.text} live={false} />
          <p className="flex items-center gap-2 pt-1 text-xs font-medium text-text-muted">
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-[2px] bg-text-muted"
            />
            {t('stoppedNote')}
          </p>
        </>
      )
    case 'login':
      return (
        <>
          <ReplyText text={reply.text} live={false} />
          <LoginCard agentName={agentName} onRetry={onRetry} />
        </>
      )
    case 'error':
      return (
        <>
          <ReplyText text={reply.text} live={false} />
          <div className="max-w-[560px]">
            <FormAlert>{reply.error ?? t('streamLost')}</FormAlert>
          </div>
        </>
      )
  }
}

/** Paper: "Sem login no claude" — o comando para logar e "Tentar de novo". */
function LoginCard({
  agentName,
  onRetry,
}: {
  agentName: string
  onRetry?: () => void
}) {
  const t = useTranslations('chat.login')
  const common = useTranslations('common')
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  const command = t('command')

  return (
    <Alert
      variant="destructive"
      className="flex max-w-[560px] flex-col gap-2.5 rounded-md px-4 py-3.5"
    >
      <AlertTitle className="flex items-center gap-2 text-base font-semibold">
        <CircleAlert
          aria-hidden="true"
          strokeWidth={1.5}
          className="size-4 text-danger-text"
        />
        {t('title')}
      </AlertTitle>
      <AlertDescription className="text-sm leading-base text-text">
        {t('description', { agent: agentName })}
      </AlertDescription>
      <div className="flex items-center justify-between gap-2 rounded-sm bg-surface px-3 py-2">
        <code className="font-mono text-sm text-text">{command}</code>
        <Button
          variant="ghost"
          size="xs"
          className="font-semibold text-text-muted"
          onClick={async () => {
            setCopy((await copyText(command)) ? 'copied' : 'failed')
          }}
        >
          {copy === 'copied' ? t('copied') : t('copy')}
        </Button>
      </div>
      {copy === 'failed' ? (
        <p className="text-xs text-danger-text">{common('copyFailed')}</p>
      ) : null}
      {onRetry ? (
        <div>
          <Button
            size="default"
            className="bg-text px-3.5 font-semibold text-surface hover:bg-text/90 active:bg-text/80"
            onClick={onRetry}
          >
            {t('retry')}
          </Button>
        </div>
      ) : null}
    </Alert>
  )
}
