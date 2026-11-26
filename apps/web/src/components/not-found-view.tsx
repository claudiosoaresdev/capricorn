import type { ReactNode } from 'react'

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'

type NotFoundViewProps = {
  eyebrow: string
  title: string
  description: string
  /** Link de volta ao início (cada chamador usa o seu Link). */
  action: ReactNode
}

/**
 * Página 404 (e de erro) no shell de entrada do Capricorn: `Empty` do shadcn
 * numa coluna de 380px, alinhado à esquerda como o `AuthResult`.
 */
export function NotFoundView({
  eyebrow,
  title,
  description,
  action,
}: NotFoundViewProps) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-12">
      <Empty
        variant="inline"
        className="max-w-[380px] flex-none gap-7 text-wrap"
      >
        <EmptyHeader className="max-w-none items-start gap-2">
          <p className="font-mono text-2xs tracking-caps text-muted-foreground uppercase">
            {eyebrow}
          </p>
          <EmptyTitle
            asChild
            className="font-display text-2xl font-bold tracking-tight"
          >
            <h1>{title}</h1>
          </EmptyTitle>
          <EmptyDescription className="text-base text-muted-foreground">
            {description}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="max-w-none items-stretch">
          {action}
        </EmptyContent>
      </Empty>
    </main>
  )
}
