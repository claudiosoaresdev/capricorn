import type { ReactNode } from 'react'

type SettingsHeaderProps = {
  title: string
  description?: string
  /** Botões à direita do título (empilham abaixo no celular). */
  actions?: ReactNode
  /** Nível do título: 1 na página, 2 numa seção da página. */
  level?: 1 | 2
  /** id do título (para `aria-labelledby` da seção). */
  id?: string
}

/** Título (display 30/700) e subtítulo muted das telas de Configurações. */
export function SettingsHeader({
  title,
  description,
  actions,
  level = 1,
  id,
}: SettingsHeaderProps) {
  const Heading = level === 1 ? 'h1' : 'h2'
  return (
    <div className="flex flex-col gap-4 @xl:flex-row @xl:items-start @xl:justify-between">
      <div className="flex max-w-xl flex-col gap-1.5">
        <Heading
          id={id}
          className={
            level === 1
              ? 'font-display text-2xl font-bold tracking-tight text-text'
              : 'font-display text-xl font-bold tracking-tight text-text'
          }
        >
          {title}
        </Heading>
        {description ? (
          <p className="text-base text-text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>
      ) : null}
    </div>
  )
}
