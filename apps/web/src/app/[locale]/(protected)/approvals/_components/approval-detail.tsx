'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { ClockIcon } from 'lucide-react'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Card } from '@/components/ui/card'
import { Item, ItemContent } from '@/components/ui/item'
import { Progress } from '@/components/ui/progress'
import type { ApprovalItem } from '@/lib/api/types'
import { initialsOf } from '@/lib/initials'

import {
  APPROVAL_WARN_MS,
  blockingOf,
  useApprovalClock,
} from './approval-format'
import {
  AlwaysNote,
  ExpiredBlockingNote,
  PermissionDetailHeader,
} from './permission-approval'

/** Rótulo de seção do painel (Paper: 12/600, caixa alta, tracking-caps). */
function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <p className="text-xs font-semibold tracking-caps text-text-muted uppercase">
      {children}
    </p>
  )
}

/** Linha da tabela "Pedido por" / "Projeto" (Paper: 13/500 muted e 13/600). */
function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-divider px-3.5 py-3 last:border-b-0">
      <dt className="grow text-sm font-medium text-text-muted">{label}</dt>
      <dd className="text-sm font-semibold text-text">{value}</dd>
    </div>
  )
}

/** Linha do prazo (Paper: 13 text e o horário mono 12). */
function DeadlineRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-sm text-text">{label}</dt>
      <dd className="font-mono text-xs leading-[18px] text-text">{value}</dd>
    </div>
  )
}

/**
 * O que acompanha o pedido aberto (Paper "Painel direito"): quem pediu e o
 * projeto, quem pode aprovar (o primeiro que decidir resolve), o prazo de
 * 24 h com o aviso em 20 h e a nota do Desfazer. No computador fica no painel
 * de 440px; no celular, logo abaixo do cartão.
 */
export function ApprovalDetail({
  item,
  meId,
}: {
  item: ApprovalItem
  meId: string | undefined
}) {
  const t = useTranslations('approvals.detail')
  const permissionT = useTranslations('approvals.permission')
  const clock = useApprovalClock()
  const warnAt = new Date(
    Date.parse(item.createdAt) + APPROVAL_WARN_MS,
  ).toISOString()

  const { permission } = item
  const blocking = blockingOf(item)

  return (
    <div className="flex flex-col gap-[18px]">
      {permission ? (
        <PermissionDetailHeader item={item} permission={permission} />
      ) : (
        <Card className="gap-0 rounded-md border border-border py-0 ring-0">
          <dl>
            <Row
              label={t('requestedBy')}
              value={t('requester', {
                name: item.requestedBy.name,
                role: item.requestedBy.roleTitle,
              })}
            />
            <Row label={t('project')} value={item.project.name} />
          </dl>
        </Card>
      )}

      <section className="flex flex-col gap-2.5 border-t border-divider pt-3.5">
        <SectionTitle>
          {t('approvers', { count: item.approvers.length })}
        </SectionTitle>
        {item.approvers.map((approver) => (
          <div key={approver.userId} className="flex items-center gap-2.5">
            <Avatar variant="initials" size="sm">
              <AvatarFallback className="font-display text-[10px] leading-3">
                {initialsOf(approver.name)}
              </AvatarFallback>
            </Avatar>
            <span className="grow text-sm font-semibold text-text">
              {approver.userId === meId
                ? t('you', { name: approver.name })
                : approver.name}
            </span>
            <span className="text-xs text-text-muted">
              {t(`roles.${approver.role}`)}
            </span>
          </div>
        ))}
        <p className="text-xs text-text-muted">{t('firstWins')}</p>
      </section>

      <section className="flex flex-col gap-2.5 border-t border-divider pt-3.5">
        <SectionTitle>{t('deadline')}</SectionTitle>
        <dl className="flex flex-col gap-2.5">
          <DeadlineRow
            label={t('requested')}
            value={clock.day(item.createdAt)}
          />
          <DeadlineRow label={t('warnAt')} value={clock.day(warnAt)} />
          {blocking ? (
            <DeadlineRow
              label={t('expired')}
              value={t('nobodyDecided', { time: clock.day(item.expiresAt) })}
            />
          ) : (
            <DeadlineRow
              label={t('expires')}
              value={clock.day(item.expiresAt)}
            />
          )}
        </dl>
        <Progress
          value={blocking ? 100 : clock.expiry(item).elapsed}
          aria-label={t('deadline')}
          className={cn(
            'bg-fill-2',
            blocking && '[&_[data-slot=progress-indicator]]:bg-warn',
          )}
        />
      </section>

      {blocking ? (
        <>
          <ExpiredBlockingNote permission={blocking.permission} />
          <p className="text-xs leading-[18px] text-text-muted">
            {t('resumeNote')}
          </p>
        </>
      ) : permission ? (
        <>
          {item.canAlways ? <AlwaysNote item={item} /> : null}
          <p className="text-xs leading-[18px] text-text-muted">
            {permissionT('undoNote', { action: permission.action })}
          </p>
        </>
      ) : (
        <Item className="gap-2.5 rounded-md bg-fill-1 px-3.5 py-3">
          <ClockIcon aria-hidden="true" className="size-4 text-text-muted" />
          <ItemContent className="text-sm font-medium text-text">
            {t('undoNote')}
          </ItemContent>
        </Item>
      )}
    </div>
  )
}
