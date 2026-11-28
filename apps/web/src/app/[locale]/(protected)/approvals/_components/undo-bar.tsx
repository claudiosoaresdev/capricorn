'use client'

import { useTranslations } from 'next-intl'

import { Undo2Icon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import type { PermissionAction } from '@/lib/api/types'

import { UNDO_WINDOW_S } from './approval-format'

/**
 * Depois de aprovar (Paper "Sua vez · Desfazer ativo"): "A contratação começa
 * em {s} s" 17/600, a dica 13 text-muted, **Desfazer** com contorno text
 * (36px) e a barra de 4px no pé do cartão, que esvazia com a contagem.
 * Depois de recusar, o mesmo com "Você recusou" e "Dá para desfazer por {s} s".
 * Num pedido de permissão (`action`), "O push começa em {s} s" e a dica de que
 * o Desfazer vale até a ação começar.
 */
export function UndoBar({
  rejected,
  action,
  seconds,
  pending,
  onUndo,
}: {
  rejected: boolean
  action?: PermissionAction | undefined
  seconds: number
  pending: boolean
  onUndo: () => void
}) {
  const t = useTranslations('approvals.states')
  const permission = useTranslations('approvals.permission')
  const title = rejected
    ? t('youRejected')
    : action
      ? permission('startsIn', { action, seconds })
      : t('startsIn', { seconds })
  const hint = rejected
    ? t('undoFor', { seconds })
    : action
      ? permission('undoHint', { action })
      : t('undoHint')
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="font-display text-lg font-semibold text-text">
            {title}
          </p>
          <p className="text-sm text-text-muted">{hint}</p>
        </div>
        <Button
          variant="outline"
          size="lg"
          className="gap-1.5 border-text px-4"
          disabled={pending}
          onClick={onUndo}
        >
          <Undo2Icon aria-hidden="true" />
          {t('undo')}
        </Button>
      </div>
      <Progress
        value={(seconds / UNDO_WINDOW_S) * 100}
        aria-label={rejected ? hint : title}
        className="absolute bottom-0 left-0 rounded-none bg-fill-2 *:data-[slot=progress-indicator]:bg-text"
      />
    </>
  )
}
