'use client'

import { Fragment, type ReactNode, useRef, useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'

import { useQueryClient } from '@tanstack/react-query'
import { isToday, isYesterday } from 'date-fns'
import { CirclePause, Clock3, Monitor, MonitorOff } from 'lucide-react'
import { parseAsString, useQueryState } from 'nuqs'

import { AgentFace } from '@/components/agent-face'
import { FormAlert } from '@/components/form-alert'
import { LoadError } from '@/components/load-error'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Bubble, BubbleContent } from '@/components/ui/bubble'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Message } from '@/components/ui/message'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller'
import { useChat } from '@/hooks/use-chat'
import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { plansQueryKey, usePlans } from '@/hooks/use-plans'
import { type RunStream, useRunStream } from '@/hooks/use-run-stream'
import { Link } from '@/i18n/navigation'
import { apiErrorMessage, errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import type {
  AgentIconScheme,
  ChatMessage,
  CompanyMembership,
  PlanView,
} from '@/lib/api/types'
import {
  describeReply,
  type FinishedRun,
  messageOutcome,
} from '@/lib/chat/agent-reply'

import { AgentReplyBlock } from './agent-reply-block'
import { ChatComposer } from './chat-composer'
import { PlanCard } from './plan-card'
import { isPlanActive } from './plan-format'
import { PlanPanel } from './plan-panel'
import { PlanStatusBox } from './plan-status-box'

type AgentChatProps = {
  projectId: string
  agentId: string
  agentName: string
  /** Rosto gravado na contratação (sem ele, o sorteio estável pelo id). */
  agentIcon?: { face: number; scheme: AgentIconScheme }
  /** É a Capri: o chat ganha o cartão do plano, o painel "Plano" e os textos do compositor por estado. */
  capri?: boolean
}

/** Quando cada rascunho substituído deu lugar ao seguinte do mesmo chat. */
function replacedAtOf(plans: PlanView[]): Map<string, string> {
  const byDate = [...plans].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  )
  const result = new Map<string, string>()
  byDate.forEach((plan, index) => {
    const next = byDate
      .slice(index + 1)
      .find((later) => later.chatId === plan.chatId)
    if (plan.status === 'replaced' && next) result.set(plan.id, next.createdAt)
  })
  return result
}

/**
 * Execução ainda sem resposta: a da última pergunta, se ela está na fila ou
 * entregue e nenhuma mensagem do agente a respondeu (ao recarregar a página,
 * o chat volta a acompanhá-la).
 */
function pendingRunId(messages: ChatMessage[]): string | undefined {
  const last = messages.filter((m) => m.role === 'person').at(-1)
  if (
    !last?.runId ||
    (last.status !== 'queued' && last.status !== 'delivered')
  ) {
    return undefined
  }
  const answered = messages.some(
    (m) => m.role === 'agent' && m.runId === last.runId,
  )
  return answered ? undefined : last.runId
}

const twoDigits = (value: number) => String(value).padStart(2, '0')

/**
 * Chat com um agente (Paper: "Agentes - Conversa com agente"): topo com o
 * rosto e o nome, as mensagens (pessoa à direita; agente com as ferramentas
 * e a resposta chegando aos poucos) e o compositor. Computador desligado =
 * faixa amarela acima do compositor; projeto sem computador (`runner: null`
 * na lista, ou 409 ao enviar) = o centro explica e o compositor fica
 * desligado. Limite do mês em 100% (402 `spending_limit_reached`) = aviso
 * "Sem crédito" com a mensagem da API (e "Aumentar limite" para Dono/Admin);
 * o texto fica no compositor. A lista é um `log` (leitores de tela ouvem as novas mensagens) e
 * a resposta ao vivo fica `aria-busy` enquanto chega.
 */
export function AgentChat({
  projectId,
  agentId,
  agentName,
  agentIcon,
  capri = false,
}: AgentChatProps) {
  const t = useTranslations('chat')
  const common = useTranslations('common')
  const format = useFormatter()
  const { company, companies } = useCurrentCompany()
  // a empresa dona do projeto; sem vínculo por projeto (dono/admin), a atual
  const membership =
    companies.find((c) => c.projectIds.includes(projectId)) ?? company
  const companyId = membership?.companyId
  const { messages, send, cancel } = useChat(companyId, projectId, agentId)
  const [finishedRuns, setFinishedRuns] = useState<Record<string, FinishedRun>>(
    {},
  )
  // 409 project_without_runner ao enviar: o projeto não está em nenhum computador
  const [rejectedNoRunner, setRejectedNoRunner] = useState(false)
  // 402 spending_limit_reached ao enviar: a mensagem da API ("Os agentes de … pararam")
  const [noCredit, setNoCredit] = useState<string | null>(null)

  const list = messages.data?.messages ?? []
  const runner = messages.data?.runner
  const noRunner = rejectedNoRunner || runner === null
  const runId = pendingRunId(list)
  const plans = usePlans(capri ? companyId : undefined, projectId).data ?? []
  const [planParam, setPlanParam] = useQueryState('plan', parseAsString)
  const [, setTab] = useQueryState('tab', parseAsString)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const queryClient = useQueryClient()
  // a lista para de ser consultada sem plano aberto: ao enviar e quando a
  // resposta acaba, a Capri pode ter proposto um
  const reloadPlans = () => {
    if (capri && companyId) {
      void queryClient.invalidateQueries({
        queryKey: plansQueryKey(companyId, projectId),
      })
    }
  }
  // os planos nascidos neste chat, pela execução da Capri que os propôs
  const chatRuns = new Set(list.flatMap((m) => (m.runId ? [m.runId] : [])))
  const chatPlans = plans
    .filter((plan) => chatRuns.has(plan.proposedByRunId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const replacedAt = replacedAtOf(plans)
  const panelPlans = plans.filter((plan) => plan.status !== 'replaced')
  const selectedPlan =
    panelPlans.find((plan) => plan.id === planParam) ?? panelPlans[0]
  const latestPlan = chatPlans.filter((p) => p.status !== 'replaced').at(-1)
  const chat = companyId ? { companyId, projectId, agentId } : undefined
  const run = useRunStream(chat, runId, (id, final: RunStream) => {
    reloadPlans()
    setFinishedRuns((current) => ({
      ...current,
      [id]: {
        status: final.status as FinishedRun['status'],
        error: final.error,
        tools: final.tools,
      },
    }))
  })
  const running = run.status === 'running'

  const timeOf = (iso: string) => {
    const date = new Date(iso)
    return t('time', {
      hour: twoDigits(date.getHours()),
      minute: twoDigits(date.getMinutes()),
    })
  }
  const dayOf = (iso: string) => {
    const date = new Date(iso)
    if (isToday(date)) return t('today')
    if (isYesterday(date)) return t('yesterday')
    return format.dateTime(date, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  }

  async function onSend(text: string): Promise<boolean> {
    try {
      await send.mutateAsync(text)
      setNoCredit(null)
      reloadPlans()
      return true
    } catch (error) {
      const code = errorCodeOf(error)
      if (code === 'project_without_runner') setRejectedNoRunner(true)
      setNoCredit(
        code === 'spending_limit_reached'
          ? (apiErrorMessage(error) ?? common(`errors.${code}`))
          : null,
      )
      return false
    }
  }

  // "Parar" só aparece respondendo, e só se responde com uma execução
  const onStop = () => cancel.mutate(runId as string)

  const questionOf = (id: string | undefined) =>
    list.find((m) => m.role === 'person' && m.runId === id)?.text

  const rows = list.map((message, index) => {
    const day = dayOf(message.createdAt)
    const previous = list[index - 1]
    const newDay = !previous || dayOf(previous.createdAt) !== day
    let body: ReactNode
    if (message.role === 'person') {
      body = (
        <div className="flex flex-col items-end gap-2">
          <Message align="end">
            <Bubble
              variant="secondary"
              align="end"
              className="max-w-panel max-md:max-w-sidebar"
            >
              <BubbleContent className="rounded-t-md rounded-br-xs rounded-bl-md px-3.5 py-2.5 text-md leading-md whitespace-pre-wrap text-text max-md:rounded-t-lg max-md:rounded-bl-lg max-md:bg-fill-1">
                {message.text}
              </BubbleContent>
            </Bubble>
          </Message>
          {message.status === 'queued' && runner?.online === false ? (
            <p className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
              <Clock3
                aria-hidden="true"
                strokeWidth={1.5}
                className="size-3.5"
              />
              {t('queued')}
            </p>
          ) : null}
        </div>
      )
    } else {
      const finished = message.runId ? finishedRuns[message.runId] : undefined
      const question = questionOf(message.runId)
      body = (
        <AgentReplyBlock
          projectId={projectId}
          agentId={agentId}
          agentName={agentName}
          agentIcon={agentIcon}
          time={timeOf(message.createdAt)}
          reply={describeReply(messageOutcome(message, finished))}
          tools={finished?.tools ?? []}
          live={false}
          onRetry={
            question === undefined ? undefined : () => void onSend(question)
          }
        />
      )
    }
    return (
      <Fragment key={message.id}>
        {newDay ? <DayDivider label={day} /> : null}
        <MessageScrollerItem messageId={message.id}>{body}</MessageScrollerItem>
        {message.role === 'agent' && companyId
          ? chatPlans
              .filter((plan) => plan.proposedByRunId === message.runId)
              .map((plan) => (
                <MessageScrollerItem
                  key={plan.id}
                  messageId={`plan-${plan.id}`}
                  // o plano muda a cada consulta: o log não lê o cartão de novo
                  aria-live="off"
                  className="flex flex-col gap-4 pl-10 max-md:pl-0"
                >
                  <PlanCard
                    plan={plan}
                    replacedAt={replacedAt.get(plan.id) ?? null}
                    companyId={companyId}
                    projectId={projectId}
                    onAdjust={() => composerRef.current?.focus()}
                  />
                  {plan.status === 'replaced' ? null : (
                    <PlanStatusBox
                      plan={plan}
                      companyId={companyId}
                      projectId={projectId}
                      membership={membership}
                    />
                  )}
                </MessageScrollerItem>
              ))
          : null}
      </Fragment>
    )
  })

  // a resposta ao vivo, até a gravada chegar na lista
  const live =
    runId && run.status !== 'idle' ? (
      <MessageScrollerItem messageId={`live-${runId}`} aria-busy={running}>
        <AgentReplyBlock
          projectId={projectId}
          agentId={agentId}
          agentName={agentName}
          agentIcon={agentIcon}
          time={timeOf(new Date().toISOString())}
          reply={describeReply(run)}
          tools={run.tools}
          live={running}
        />
      </MessageScrollerItem>
    ) : null

  const placeholder = noRunner
    ? t('noRunner.placeholder')
    : latestPlan?.status === 'awaiting_start'
      ? t('placeholderAdjust', { agent: agentName })
      : latestPlan && isPlanActive(latestPlan.status)
        ? t('placeholderPlanRunning', { agent: agentName })
        : t('placeholder', { agent: agentName })

  return (
    <div className="flex h-[calc(100svh-3.5rem)] min-h-0 bg-surface">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-divider px-5 max-md:h-13 max-md:px-4">
          <AgentFace
            agentId={agentId}
            name={agentName}
            icon={agentIcon}
            className="max-md:size-8"
          />
          <div className="flex min-w-0 flex-col gap-px">
            <h1 className="font-display text-lg leading-lg font-semibold text-text max-md:text-md max-md:leading-sm">
              {agentName}
            </h1>
            {running ? (
              <p className="flex items-center gap-1.5 text-2xs font-medium text-text-muted md:hidden">
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full bg-live"
                />
                {t('status.replying')}
              </p>
            ) : null}
          </div>
        </header>

        {noRunner ? (
          <NoRunner />
        ) : (
          <MessageScrollerProvider autoScroll defaultScrollPosition="end">
            <MessageScroller className="flex-1">
              <MessageScrollerViewport
                role="log"
                aria-live="polite"
                aria-label={t('messagesLabel', { agent: agentName })}
              >
                <MessageScrollerContent className="mx-auto w-full max-w-chat gap-4.5 px-6 pt-4 pb-4 max-md:gap-4 max-md:px-4">
                  {messages.isError ? (
                    <LoadError
                      message={t('loadError')}
                      retryLabel={t('retry')}
                      onRetry={() => void messages.refetch()}
                    />
                  ) : null}
                  {rows}
                  {live}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton />
            </MessageScroller>
          </MessageScrollerProvider>
        )}

        <footer className="mx-auto w-full max-w-chat shrink-0 px-6 pt-3 pb-5 max-md:px-2.5 max-md:pb-2">
          {runner?.online === false && !rejectedNoRunner ? (
            <Alert
              variant="warning"
              role="status"
              className="mb-2.5 flex items-center gap-2.5 rounded-md px-3.5 py-2.5"
            >
              <Monitor
                aria-hidden="true"
                strokeWidth={1.4}
                className="size-4 text-warn-text"
              />
              <AlertTitle className="flex-1 text-sm font-semibold">
                {t('offline.title', { count: runner.stoppedAgents })}
              </AlertTitle>
              <span className="text-xs font-medium max-md:hidden">
                {t('offline.hint')}
              </span>
            </Alert>
          ) : null}
          {noCredit ? (
            <NoCredit message={noCredit} membership={membership} />
          ) : null}
          {send.isError && !noRunner && !noCredit ? (
            <div className="mb-2.5">
              <FormAlert>{common(errorMessageKey(send.error))}</FormAlert>
            </div>
          ) : null}
          <ChatComposer
            inputRef={composerRef}
            placeholder={placeholder}
            disabled={!chat || noRunner}
            running={running}
            onSend={onSend}
            onStop={onStop}
          />
        </footer>
      </div>
      {selectedPlan && companyId ? (
        <PlanPanel
          plans={panelPlans}
          selected={selectedPlan}
          onSelect={(id) => {
            void setTab('plan')
            void setPlanParam(id)
          }}
          companyId={companyId}
          projectId={projectId}
        />
      ) : null}
    </div>
  )
}

function DayDivider({ label }: { label: string }) {
  return (
    <div
      role="separator"
      aria-label={label}
      className="flex items-center gap-3"
    >
      <span className="h-px flex-1 bg-divider" />
      <span className="text-xs leading-xs font-semibold tracking-caps text-text-muted uppercase">
        {label}
      </span>
      <span className="h-px flex-1 bg-divider" />
    </div>
  )
}

/**
 * 402 `spending_limit_reached` (Paper "Faixa · Sem crédito" dos Limites):
 * danger-bg com borda danger, "Sem crédito", a mensagem da API e, para quem
 * muda limites (Dono/Admin), **Aumentar limite** para `/limits`.
 */
function NoCredit({
  message,
  membership,
}: {
  message: string
  membership: CompanyMembership | null | undefined
}) {
  const t = useTranslations('chat.noCredit')
  const canEdit = useCompanyPermissions(membership)?.editLimits ?? false
  return (
    <Alert
      variant="destructive"
      className="mb-2.5 flex items-center gap-3 rounded-sm border-danger px-3.5 py-3 *:[svg]:translate-y-0"
    >
      <CirclePause
        aria-hidden="true"
        strokeWidth={1.4}
        className="text-danger-text"
      />
      <div className="flex flex-1 flex-col gap-0.5">
        <AlertTitle className="text-sm leading-base font-semibold">
          {t('title')}
        </AlertTitle>
        <AlertDescription className="text-xs leading-xs">
          {message}
        </AlertDescription>
      </div>
      {canEdit ? (
        <Button asChild className="h-7.5 shrink-0 px-3 text-xs font-semibold">
          <Link href="/limits">{t('increase')}</Link>
        </Button>
      ) : null}
    </Alert>
  )
}

/** Paper: "project_without_runner" — o centro explica como abrir a pasta. */
function NoRunner() {
  const t = useTranslations('chat.noRunner')
  return (
    <Empty className="gap-3.5 p-10">
      <EmptyHeader className="max-w-[420px] gap-3.5">
        <EmptyMedia className="mb-0 size-14 rounded-lg bg-fill-1">
          <MonitorOff
            aria-hidden="true"
            strokeWidth={1.2}
            className="size-6.5 text-text-muted"
          />
        </EmptyMedia>
        <EmptyTitle className="font-display text-xl leading-xl font-semibold text-text">
          {t('title')}
        </EmptyTitle>
        <EmptyDescription className="text-md leading-md text-text-muted">
          <span>{t('description')}</span> <span>{t('detail')}</span>
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}
