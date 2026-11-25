import type { ReactNode } from 'react'

import { CircleAlert } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'

type FormAlertProps = {
  /** Linha de título opcional (ex.: "Muitas tentativas"). */
  title?: string
  children: ReactNode
}

/**
 * Aviso de erro acima dos campos de um formulário: `Alert` do shadcn na
 * variante `destructive` (tokens danger do design).
 */
export function FormAlert({ title, children }: FormAlertProps) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" strokeWidth={1.4} />
      {title ? (
        <>
          <AlertTitle>{title}</AlertTitle>
          <AlertDescription>{children}</AlertDescription>
        </>
      ) : (
        <AlertTitle>{children}</AlertTitle>
      )}
    </Alert>
  )
}
