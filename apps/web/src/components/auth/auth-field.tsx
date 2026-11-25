import type { ReactNode } from 'react'

type AuthFieldProps = {
  /** id do controle; o erro usa `${id}-error` (aria-describedby). */
  id: string
  label: string
  /** À direita do rótulo (ex.: link "Esqueci a senha"). */
  labelAside?: ReactNode
  /** Mensagem já traduzida. */
  error?: string
  /** Mostrado abaixo do controle quando não há erro (ex.: contador de senha). */
  hint?: ReactNode
  children: ReactNode
}

/** Rótulo 13/600, controle e mensagem de erro (danger-text) logo abaixo. */
export function AuthField({
  id,
  label,
  labelAside,
  error,
  hint,
  children,
}: AuthFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {labelAside ? (
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor={id} className="text-sm font-semibold text-text">
            {label}
          </label>
          {labelAside}
        </div>
      ) : (
        <label htmlFor={id} className="text-sm font-semibold text-text">
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-danger-text">
          {error}
        </p>
      ) : (
        hint
      )}
    </div>
  )
}
