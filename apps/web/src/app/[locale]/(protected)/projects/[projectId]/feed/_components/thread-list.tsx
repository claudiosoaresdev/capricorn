'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import type { FeedThread } from '@/lib/api/types'

import { statusTextClass, useFeedTime } from './feed-post'

type ThreadListProps = {
  threads: FeedThread[]
  selectedId: string | undefined
  onSelect: (threadId: string) => void
}

/**
 * Lista de threads (Paper "Painel · Threads"): "THREADS · {n}", a Geral (#)
 * primeiro e uma por tarefa (número, título, hora do último post, o status e
 * "{autor}: {texto}"), a escolhida em tint-selected; embaixo, a nota de que
 * não existe canal escondido.
 */
export function ThreadList({ threads, selectedId, onSelect }: ThreadListProps) {
  const t = useTranslations('feed')
  const timeOf = useFeedTime()

  return (
    <nav
      aria-label={t('threadsLabel')}
      className="flex flex-col gap-0.5 px-3 py-4"
    >
      <h2 className="px-2 pb-2 text-xs leading-xs font-semibold tracking-caps text-text-muted">
        {t('threads', { count: threads.length })}
      </h2>
      <ul className="flex flex-col gap-0.5">
        {threads.map((thread) => {
          const selected = thread.id === selectedId
          const task = thread.task
          const general = thread.kind === 'general'
          const last = thread.lastPost
          const preview = last
            ? t('lastPost', { by: last.by, text: last.text })
            : null
          return (
            <li key={thread.id}>
              <button
                type="button"
                onClick={() => onSelect(thread.id)}
                aria-current={selected ? 'true' : undefined}
                className={cn(
                  'flex w-full gap-2.5 rounded-sm px-2 py-2.5 text-left transition-colors hover:bg-tint-hover focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none',
                  selected && 'bg-tint-selected hover:bg-tint-selected',
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'flex size-7 shrink-0 items-center justify-center rounded-sm font-mono text-sm leading-xs font-bold',
                    selected
                      ? 'bg-surface text-primary-text'
                      : 'bg-fill-2 text-text',
                  )}
                >
                  {general ? '#' : (task?.n ?? '—')}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-sm leading-sm font-semibold text-text">
                      {general ? t('general') : (task?.title ?? t('goneTask'))}
                    </span>
                    {last ? (
                      <span className="shrink-0 font-mono text-2xs leading-2xs text-text-muted">
                        {timeOf(last.at)}
                      </span>
                    ) : null}
                  </span>
                  <span className="line-clamp-1 text-xs leading-xs text-text-muted">
                    {task ? (
                      <span
                        className={cn(
                          'font-semibold',
                          statusTextClass(task.status),
                        )}
                      >
                        {t(`status.${task.status}`)}
                      </span>
                    ) : null}
                    {task && preview ? ' · ' : null}
                    {preview ? <span>{preview}</span> : null}
                    {general && !preview ? <span>{t('noPosts')}</span> : null}
                  </span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 rounded-md bg-fill-1 p-3 text-xs leading-sm text-text-muted">
        {t('note')}
      </p>
    </nav>
  )
}
