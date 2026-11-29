'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { ChevronLeft, TextAlignStart } from 'lucide-react'
import { parseAsString, useQueryState } from 'nuqs'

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
import { Spinner } from '@/components/ui/spinner'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useCurrentProject } from '@/hooks/use-current-project'
import { useFeedThreads } from '@/hooks/use-feed'
import { useTeams } from '@/hooks/use-teams'
import { Link } from '@/i18n/navigation'

import { ThreadList } from './thread-list'
import { ThreadView } from './thread-view'

/**
 * Feed do projeto (Paper "Agentes - Feed do projeto"): no centro, a thread
 * escolhida (`?thread=<id>`, padrão a Geral) com o compositor; à direita, as
 * threads. Sem nada além da Geral vazia, o centro mostra "Nada no feed ainda"
 * com "Pedir algo à Capri". No celular, uma coisa de cada vez: a lista sem
 * `?thread`, a thread com ele (e "Threads" para voltar). Tudo por consulta a
 * cada 5 s.
 */
export function FeedView({ projectId }: { projectId: string }) {
  const t = useTranslations('feed')
  const { company, companies } = useCurrentCompany()
  // a empresa dona do projeto; sem vínculo por projeto (dono/admin), a atual
  const companyId = (
    companies.find((c) => c.projectIds.includes(projectId)) ?? company
  )?.companyId
  const { project } = useCurrentProject()
  const projectName = project?.id === projectId ? project.name : undefined
  const threads = useFeedThreads(companyId, projectId)
  const capri = useTeams(companyId).data?.capri
  const [threadParam, setThreadParam] = useQueryState('thread', parseAsString)
  // rascunho por thread: trocar de thread e voltar não perde o texto
  const [drafts, setDrafts] = useState<Record<string, string>>({})

  const list = threads.data ?? []
  const selected = list.find((item) => item.id === threadParam) ?? list[0]
  const onlyGeneral = list.length === 1 && list[0]?.postCount === 0

  const subtitle = projectName
    ? t('subtitle', { project: projectName, count: list.length })
    : t('subtitleNoProject', { count: list.length })

  let body
  // só a primeira leitura que falha toma a tela; uma consulta de fundo que
  // falha vira um aviso pequeno e o feed (com o rascunho) fica
  if (threads.isError && !threads.data) {
    body = (
      <div className="p-6">
        <LoadError
          message={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void threads.refetch()}
        />
      </div>
    )
  } else if (!selected || !companyId) {
    body = (
      <p
        role="status"
        className="flex items-center gap-2 p-6 text-sm text-text-muted"
      >
        <Spinner aria-hidden="true" />
        {t('loading')}
      </p>
    )
  } else {
    body = (
      <ThreadView
        // trocar de thread zera as notas de menção (o rascunho fica em `drafts`)
        key={selected.id}
        thread={selected}
        companyId={companyId}
        projectId={projectId}
        draft={drafts[selected.id]}
        onDraftChange={(text) =>
          setDrafts((current) => ({ ...current, [selected.id]: text }))
        }
        empty={
          onlyGeneral ? (
            <FeedEmpty
              capriHref={
                capri ? `/projects/${projectId}/agents/${capri.id}` : undefined
              }
            />
          ) : undefined
        }
      />
    )
  }

  return (
    <div className="flex h-[calc(100svh-3.5rem)] min-h-0 bg-surface">
      <section
        className={cn(
          'flex min-w-0 flex-1 flex-col',
          !threadParam && 'max-lg:hidden',
        )}
      >
        <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-divider px-5 max-md:px-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void setThreadParam(null)}
            className="-ml-2 gap-1 px-2 lg:hidden"
          >
            <ChevronLeft aria-hidden="true" />
            {t('back')}
          </Button>
          <TextAlignStart
            aria-hidden="true"
            strokeWidth={1.6}
            className="size-4.5 shrink-0 text-text max-lg:hidden"
          />
          <h1 className="font-display text-lg leading-md font-semibold text-text">
            {t('title')}
          </h1>
          <p className="min-w-0 truncate text-sm leading-sm font-medium text-text-muted">
            {threads.data ? subtitle : null}
          </p>
        </header>
        {threads.isError && threads.data ? (
          <p
            role="status"
            className="flex items-center gap-2 border-b border-divider bg-danger-bg px-5 py-2 text-xs leading-xs font-medium text-danger-text"
          >
            {t('refreshError')}
            <button
              type="button"
              onClick={() => void threads.refetch()}
              className="font-semibold underline-offset-2 hover:underline"
            >
              {t('retry')}
            </button>
          </p>
        ) : null}
        {body}
      </section>
      <aside
        className={cn(
          'relative w-panel shrink-0 overflow-y-auto overscroll-contain border-l border-divider bg-surface max-lg:w-full max-lg:border-l-0',
          threadParam && 'max-lg:hidden',
        )}
      >
        {threads.data ? (
          <ThreadList
            threads={list}
            selectedId={selected?.id}
            onSelect={(id) => void setThreadParam(id)}
          />
        ) : null}
      </aside>
    </div>
  )
}

/** Paper "Feed · Vazio": nenhum plano começou e a Geral não tem posts. */
function FeedEmpty({ capriHref }: { capriHref: string | undefined }) {
  const t = useTranslations('feed.empty')
  return (
    <Empty className="flex-1 gap-3.5 py-16">
      <EmptyHeader className="max-w-[420px] gap-3.5">
        <EmptyMedia className="mb-0 size-14 rounded-lg bg-fill-1">
          <TextAlignStart
            aria-hidden="true"
            strokeWidth={1.2}
            className="size-6.5 text-text-muted"
          />
        </EmptyMedia>
        <EmptyTitle
          role="heading"
          aria-level={2}
          className="font-display text-xl leading-xl font-semibold text-text"
        >
          {t('title')}
        </EmptyTitle>
        <EmptyDescription className="text-md leading-md text-text-muted">
          {t('description')}
        </EmptyDescription>
      </EmptyHeader>
      {capriHref ? (
        <EmptyContent>
          <Button asChild className="h-9 px-4 text-sm font-semibold">
            <Link href={capriHref}>{t('askCapri')}</Link>
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  )
}
