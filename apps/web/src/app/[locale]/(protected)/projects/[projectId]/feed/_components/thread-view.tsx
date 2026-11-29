'use client'

import { type ReactNode, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'

import { FormAlert } from '@/components/form-alert'
import { LoadError } from '@/components/load-error'
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from '@/components/ui/message-scroller'
import {
  useFeedPosts,
  useFeedResponding,
  useMentionables,
  usePostToFeed,
} from '@/hooks/use-feed'
import { usePlans } from '@/hooks/use-plans'
import { useSession } from '@/hooks/use-session'
import { errorMessageKey } from '@/lib/api/errors'
import type { FeedPost as FeedPostView, FeedThread } from '@/lib/api/types'

import { FeedComposer, type FeedComposerHandle } from './feed-composer'
import { FeedPost, TaskStatusChip } from './feed-post'
import { FeedRespondingList } from './feed-responding'

type ThreadViewProps = {
  thread: FeedThread
  companyId: string
  projectId: string
  /** No lugar do cabeçalho e de "Nenhum post ainda" quando a thread não tem posts (o feed vazio). */
  empty?: ReactNode
  /** O rascunho da thread (guardado por quem troca de thread). */
  draft?: string
  onDraftChange?: (text: string) => void
}

/** Agentes que escreveram nos posts carregados (sem repetir). */
const agentsIn = (posts: FeedPostView[]) =>
  new Set(
    posts.flatMap((post) =>
      post.author.kind === 'agent' && post.author.agent
        ? [post.author.agent.id]
        : [],
    ),
  ).size

/**
 * Uma thread do feed (Paper "Thread de tarefa · Padrão" e "Geral · Resumo da
 * Capri"): cabeçalho ("TAREFA {n} · PLANO {TÍTULO}", título, status, squad,
 * líder, agentes e posts; ou "THREAD GERAL"), os posts (um `log`) e o
 * compositor. Depois do envio, cada agente mencionado ganha "✓ Virou mensagem
 * para {agente} · entra no próximo turno dele" sob o post; sem menção, o
 * aviso "Nenhum agente foi chamado" com "Chamar @{líder}" (a Capri na Geral).
 * Sob o último post, quem foi chamado e ainda vai responder.
 */
export function ThreadView({
  thread,
  companyId,
  projectId,
  empty,
  draft,
  onDraftChange,
}: ThreadViewProps) {
  const t = useTranslations('feed')
  const common = useTranslations('common')
  const posts = useFeedPosts(companyId, projectId, thread.id)
  const responding = useFeedResponding(companyId, projectId, thread.id)
  const composer = useRef<FeedComposerHandle>(null)
  const mentionables = useMentionables(companyId, projectId)
  const meId = useSession().data?.user.id
  const send = usePostToFeed(companyId, projectId, thread.id)
  const task = thread.task
  // squad e líder vêm do plano (a thread só traz número, título e status)
  const plans =
    usePlans(thread.kind === 'task' ? companyId : undefined, projectId).data ??
    []
  const planTask = plans
    .flatMap((plan) => plan.tasks)
    .find((item) => item.threadId === thread.id)
  // post enviado agora → agentes que a menção chamou
  const [mentioned, setMentioned] = useState<Record<string, string[]>>({})

  const list = posts.data ?? []
  // a quem o aviso sem menção sugere chamar: o líder da tarefa; na Geral, a Capri
  const callAgent =
    thread.kind === 'general'
      ? mentionables.data?.find((agent) => agent.squadName === null)?.name
      : planTask?.leader?.name
  const onCall = (agent: string) =>
    (composer.current as FeedComposerHandle).insertMention(agent)
  const showEmpty = Boolean(empty) && posts.isSuccess && list.length === 0
  const title =
    thread.kind === 'general' ? t('general') : (task?.title ?? t('goneTask'))

  async function onSend(text: string): Promise<boolean> {
    try {
      const result = await send.mutateAsync(text)
      setMentioned((current) => ({
        ...current,
        [result.post.id]: result.mentioned.map((agent) => agent.name),
      }))
      return true
    } catch {
      return false
    }
  }

  const details =
    thread.kind === 'task'
      ? [
          planTask?.squad?.name,
          planTask?.leader
            ? t('thread.leader', { name: planTask.leader.name })
            : undefined,
          agentsIn(list) > 0
            ? t('thread.agents', { count: agentsIn(list) })
            : undefined,
          t('thread.posts', { count: thread.postCount }),
        ]
          .filter(Boolean)
          .join(' · ')
      : t('thread.generalDescription')

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <MessageScrollerProvider autoScroll defaultScrollPosition="end">
        <MessageScroller className="flex-1">
          <MessageScrollerViewport
            role="log"
            aria-live="polite"
            aria-label={t('thread.postsLabel', { title })}
          >
            <MessageScrollerContent className="mx-auto w-full max-w-chat gap-4 px-6 pt-4 pb-4 max-md:px-4">
              {showEmpty ? (
                empty
              ) : (
                <header className="flex flex-col gap-1 border-b border-divider pb-3.5">
                  <p className="text-xs leading-xs font-semibold tracking-caps text-text-muted">
                    {task
                      ? t('thread.taskEyebrow', {
                          n: task.n,
                          plan: task.planTitle.toLocaleUpperCase(),
                        })
                      : thread.kind === 'general'
                        ? t('thread.generalEyebrow')
                        : null}
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-display text-xl leading-xl font-semibold text-text">
                      {title}
                    </h2>
                    {task ? <TaskStatusChip status={task.status} /> : null}
                  </div>
                  <p className="text-sm leading-sm font-medium text-text-muted">
                    {details}
                  </p>
                </header>
              )}
              {posts.isError ? (
                <LoadError
                  message={t('postsError')}
                  retryLabel={t('retry')}
                  onRetry={() => void posts.refetch()}
                />
              ) : null}
              {posts.isSuccess && list.length === 0 && !showEmpty ? (
                <p className="py-6 text-center text-sm leading-sm text-text-muted">
                  {t('noPosts')}
                </p>
              ) : null}
              {list.map((post) => (
                <MessageScrollerItem key={post.id} messageId={post.id}>
                  <FeedPost
                    post={post}
                    projectId={projectId}
                    mentioned={mentioned[post.id]}
                    meId={meId}
                    noMention={
                      mentioned[post.id]?.length === 0
                        ? { agent: callAgent, onCall }
                        : undefined
                    }
                  />
                </MessageScrollerItem>
              ))}
              <FeedRespondingList items={responding.data ?? []} />
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>
      <footer className="mx-auto w-full max-w-chat shrink-0 px-6 pt-3 pb-5 max-md:px-2.5 max-md:pb-2">
        {send.isError ? (
          <div className="mb-2.5">
            <FormAlert>{common(errorMessageKey(send.error))}</FormAlert>
          </div>
        ) : null}
        <FeedComposer
          ref={composer}
          placeholder={
            thread.kind === 'general'
              ? t('composer.placeholderGeneral')
              : t('composer.placeholderTask')
          }
          context={
            task ? t('composer.task', { n: task.n, title: task.title }) : title
          }
          mentionables={mentionables.data ?? []}
          onSend={onSend}
          initialText={draft}
          onTextChange={onDraftChange}
          onMentionOpen={() => void mentionables.refetch()}
        />
      </footer>
    </div>
  )
}
