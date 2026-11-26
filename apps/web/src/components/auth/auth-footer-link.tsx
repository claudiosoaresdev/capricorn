import type { ReactNode } from 'react'

import { AuthTextButton, AuthTextLink } from './auth-text-link'

type AuthFooterLinkProps = {
  prompt: string
  /** Texto do link (com `href` ou `onClick`). */
  label?: string
  /** Vai para outra página. */
  href?: string
  /** Faz uma ação no lugar de navegar (ex.: "Reenviar"). */
  onClick?: () => void
  disabled?: boolean
  /** Outro conteúdo no lugar do link (ex.: a contagem até poder reenviar). */
  children?: ReactNode
}

/**
 * Linha centrada sob o botão: "Já tem conta? Entrar". O link vai para uma
 * página (`href`) ou faz uma ação (`onClick`); `children` troca o link.
 */
export function AuthFooterLink({
  prompt,
  label,
  href,
  onClick,
  disabled,
  children,
}: AuthFooterLinkProps) {
  return (
    <p className="flex flex-wrap items-center justify-center gap-1.5 text-sm text-text-muted">
      {prompt}
      {children ??
        (href !== undefined ? (
          <AuthTextLink href={href}>{label}</AuthTextLink>
        ) : (
          <AuthTextButton disabled={disabled} onClick={onClick}>
            {label}
          </AuthTextButton>
        ))}
    </p>
  )
}
