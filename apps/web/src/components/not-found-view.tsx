import type { ReactNode } from 'react'

type NotFoundViewProps = {
  eyebrow: string
  title: string
  description: string
  /** Link de volta ao início (cada chamador usa o seu Link). */
  action: ReactNode
}

/** Página 404 no shell de entrada do Capricorn (coluna de 380px). */
export function NotFoundView({
  eyebrow,
  title,
  description,
  action,
}: NotFoundViewProps) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-12">
      <div className="flex w-full max-w-[380px] flex-col gap-7">
        <div className="flex flex-col gap-2">
          <p className="font-mono text-2xs tracking-caps text-muted-foreground uppercase">
            {eyebrow}
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            {title}
          </h1>
          <p className="text-base text-muted-foreground">{description}</p>
        </div>
        {action}
      </div>
    </main>
  )
}
