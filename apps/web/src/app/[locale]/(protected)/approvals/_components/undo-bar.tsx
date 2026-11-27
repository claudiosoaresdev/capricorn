'use client'

import { useTranslations } from 'next-intl'

import { Undo2Icon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'

import { UNDO_WINDOW_S } from './approval-format'

/**
 * Depois de aprovar (Paper "Sua vez · Desfazer ativo"): "A contratação começa
 * em {s} s" 17/600, a dica 13 text-muted, **Desfazer** com contorno text
 * (36px) e a barra de 4px no pé do cartão, que esvazia com a contagem.
 */
export function UndoBar({
  seconds,
  pending,
  onUndo,
}: {
  seconds: number
  pending: boolean
  onUndo: () => void
}) {
  const t = useTranslations('approvals.states')
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="font-display text-lg font-semibold text-text">
            {t('startsIn', { seconds })}
          </p>
          <p className="text-sm text-text-muted">{t('undoHint')}</p>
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
        aria-label={t('startsIn', { seconds })}
        className="absolute bottom-0 left-0 rounded-none bg-fill-2 *:data-[slot=progress-indicator]:bg-text"
      />
    </>
  )
}
