'use client'

import { Fragment, useState } from 'react'
import { useTranslations } from 'next-intl'

import { parseAsString, useQueryState } from 'nuqs'

import { LoadError } from '@/components/load-error'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'
import { Spinner } from '@/components/ui/spinner'
import { useApprovals } from '@/hooks/use-approvals'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useIsMobile } from '@/hooks/use-mobile'
import { useSession } from '@/hooks/use-session'

import { ApprovalCard, ApprovalSummary } from './approval-card'
import { ApprovalDetail } from './approval-detail'

/**
 * Sua vez (Paper "Sua vez · Fila do projeto"): topo de 56px com "Sua vez" e
 * a contagem, a fila (o pedido selecionado aberto, os outros resumidos com
 * **Abrir**) e, à direita, o painel do pedido. No celular (Paper "Sua vez ·
 * Celular · Todos os projetos · 375") não há painel: o detalhe abre abaixo
 * do cartão. Sem `?projectId=`, lista todos os projetos ao alcance.
 */
export function ApprovalsView() {
  const t = useTranslations('approvals')
  const { company } = useCurrentCompany()
  const session = useSession()
  const [projectId] = useQueryState('projectId', parseAsString)
  // link do feed: abre este pedido (ou o primeiro pendente se ele não estiver na fila)
  const [approvalParam] = useQueryState('approval', parseAsString)
  const approvals = useApprovals(company?.companyId, projectId ?? undefined)
  const isMobile = useIsMobile()
  const [selectedId, setSelectedId] = useState<string | null>(approvalParam)

  if (approvals.isError) {
    return (
      <div className="p-6">
        <LoadError
          message={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void approvals.refetch()}
        />
      </div>
    )
  }
  if (!company || !approvals.data) {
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

  const { items, pendingCount } = approvals.data
  const meId = session.data?.user.id
  const selected =
    items.find((item) => item.id === selectedId) ??
    items.find((item) => item.status === 'pending') ??
    items[0]
  // fixa o pedido aberto: decidir não pode trocar o cartão (o Desfazer some
  // se o primeiro pendente virar aprovado e o próximo abrir no lugar)
  if (selected && selected.id !== selectedId) setSelectedId(selected.id)

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-divider px-5">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-primary"
          />
          <h1 className="font-display text-lg leading-[22px] font-semibold text-text">
            {t('title')}
          </h1>
          <span className="text-sm font-medium text-text-muted">
            {t('count', { count: pendingCount })}
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-3 px-3 pt-4 pb-6 md:px-6">
          {selected ? (
            <>
              <div className="flex flex-col gap-1 pb-2">
                <p className="font-display text-xl font-semibold text-text">
                  {t('waiting', { count: pendingCount })}
                </p>
                <p className="text-sm font-medium text-text-muted">
                  {isMobile ? t('mobileDescription') : t('description')}
                </p>
              </div>
              {items.map((item) =>
                item.id === selected.id ? (
                  <Fragment key={item.id}>
                    <ApprovalCard
                      companyId={company.companyId}
                      item={item}
                      meId={meId}
                    />
                    {isMobile ? (
                      <ApprovalDetail item={item} meId={meId} />
                    ) : null}
                  </Fragment>
                ) : (
                  <ApprovalSummary
                    key={item.id}
                    item={item}
                    onOpen={() => setSelectedId(item.id)}
                  />
                ),
              )}
            </>
          ) : (
            <Empty variant="inline" className="pt-2">
              <EmptyHeader className="items-start text-left">
                <EmptyTitle className="font-display text-xl font-semibold text-text">
                  {t('empty.title')}
                </EmptyTitle>
                <EmptyDescription className="text-sm font-medium text-text-muted">
                  {t('empty.description')}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </div>
      </section>

      {selected && !isMobile ? (
        <aside
          aria-label={t('detail.eyebrow', {
            type: t(`types.${selected.type}`),
          })}
          className="flex w-panel shrink-0 flex-col border-l border-border bg-surface"
        >
          <div className="flex h-14 shrink-0 items-center border-b border-divider px-5">
            <p className="font-mono text-2xs font-medium tracking-[0.14em] text-text-muted uppercase">
              {t('detail.eyebrow', { type: t(`types.${selected.type}`) })}
            </p>
          </div>
          <div className="p-5">
            <ApprovalDetail item={selected} meId={meId} />
          </div>
        </aside>
      ) : null}
    </div>
  )
}
