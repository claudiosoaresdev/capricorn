'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { X } from 'lucide-react'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useCancelPlan } from '@/hooks/use-plan-actions'
import { errorMessageKey } from '@/lib/api/errors'
import type { PlanView } from '@/lib/api/types'

import { doneCount, runningCount } from './plan-format'

/**
 * "Cancelar plano" com a confirmação (Task 17): botão com contorno, ícone × e
 * texto danger; o diálogo "Cancelar o plano {título}?" com as execuções que
 * param, "O QUE FICA" e "Voltar" / "Cancelar plano" (danger). Fica no rodapé
 * do painel e, abaixo de `lg` (sem painel), no cartão do plano.
 */
export function CancelPlanButton({
  plan,
  companyId,
  projectId,
  className,
}: {
  plan: PlanView
  companyId: string
  projectId: string
  className?: string
}) {
  const t = useTranslations('plan.panel')
  const common = useTranslations('common')
  const [confirming, setConfirming] = useState(false)
  const cancel = useCancelPlan(companyId, projectId)
  const done = doneCount(plan)
  const total = plan.tasks.length

  const onCancel = () =>
    cancel.mutate(plan.id, {
      onSuccess: () => setConfirming(false),
      onError: (error) => {
        setConfirming(false)
        toast.error(common(errorMessageKey(error)))
      },
    })

  return (
    <>
      <Button
        variant="destructive-outline"
        className={className ?? 'h-8 gap-1.5 px-3'}
        onClick={() => setConfirming(true)}
      >
        <X aria-hidden="true" className="size-3.5" />
        {t('cancel')}
      </Button>
      <AlertDialog
        open={confirming}
        onOpenChange={(open) => !cancel.isPending && setConfirming(open)}
      >
        <AlertDialogContent className="gap-4 rounded-lg p-6 sm:max-w-[440px]">
          <AlertDialogHeader className="gap-2 text-left">
            <AlertDialogTitle className="font-display text-xl leading-xl font-semibold">
              {t('confirm.title', { title: plan.title })}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base leading-base text-text-muted">
              {t('confirm.description', { runs: runningCount(plan) })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-1 rounded-sm bg-fill-1 px-3 py-2.5">
            <span className="text-xs leading-xs font-semibold tracking-caps text-text-muted">
              {t('confirm.keepsEyebrow')}
            </span>
            <span className="text-sm leading-sm font-medium text-text">
              {t('confirm.keeps')}
            </span>
            <span className="font-mono text-2xs leading-2xs text-text-muted">
              {t('confirm.branch', { branch: plan.branch, done, total })}
            </span>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel
              className="h-9 font-semibold"
              disabled={cancel.isPending}
            >
              {t('confirm.back')}
            </AlertDialogCancel>
            <Button
              variant="destructive"
              className="h-9 font-semibold"
              disabled={cancel.isPending}
              onClick={onCancel}
            >
              {cancel.isPending ? t('confirm.pending') : t('confirm.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
