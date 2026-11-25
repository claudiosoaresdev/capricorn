'use client'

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
import { Spinner } from '@/components/ui/spinner'

type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  cancelLabel: string
  confirmLabel: string
  pendingLabel: string
  pending: boolean
  onConfirm: () => void
  /** Erro já renderizado (ex.: ApiErrorBanner). */
  error?: React.ReactNode
}

/**
 * Confirmação destrutiva (Paper: título, texto, "Cancelar" + ação em
 * danger). Fica aberta enquanto a ação roda; quem chama fecha no sucesso.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  cancelLabel,
  confirmLabel,
  pendingLabel,
  pending,
  onConfirm,
  error,
}: ConfirmDialogProps) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => !pending && onOpenChange(next)}
    >
      <AlertDialogContent className="gap-5 p-6 sm:max-w-md">
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle className="font-display text-xl font-bold tracking-tight">
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription className="text-base text-text-muted">
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error}
        <AlertDialogFooter className="-mx-6 -mb-6 px-6 py-4">
          <AlertDialogCancel size="xl" disabled={pending}>
            {cancelLabel}
          </AlertDialogCancel>
          <Button
            size="xl"
            variant="destructive"
            onClick={onConfirm}
            disabled={pending}
            // destrutivo do design é sólido (danger), não o tom claro do shadcn
            className="bg-danger text-white hover:bg-danger/90"
          >
            {pending ? (
              <>
                <Spinner aria-hidden="true" role="presentation" />
                {pendingLabel}
              </>
            ) : (
              confirmLabel
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
