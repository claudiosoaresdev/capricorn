type AuthHeaderProps = {
  /** Linha mono em caixa alta acima do título (ex.: "Passo 1 de 2"). */
  eyebrow?: string
  title: string
  description?: string
}

/** Cabeçalho das telas de entrada: eyebrow, título display e texto. */
export function AuthHeader({ eyebrow, title, description }: AuthHeaderProps) {
  return (
    <div className="flex flex-col gap-2">
      {eyebrow ? (
        <p className="font-mono text-2xs tracking-caps text-text-muted uppercase">
          {eyebrow}
        </p>
      ) : null}
      <h1 className="font-display text-2xl font-bold tracking-tight text-text">
        {title}
      </h1>
      {description ? (
        <p className="text-base text-text-muted">{description}</p>
      ) : null}
    </div>
  )
}
