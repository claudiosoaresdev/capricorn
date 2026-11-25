import type { ReactNode } from 'react'

import { Spinner } from '@/components/ui/spinner'

import { AuthHeader } from './auth-header'

/** Ícones de estado do Paper: círculo 48px com fundo e traço do status. */
const icons = {
  mail: (
    <svg viewBox="0 0 48 48" className="size-12 shrink-0" aria-hidden="true">
      <circle cx="24" cy="24" r="24" fill="var(--color-info-bg)" />
      <rect
        x="13"
        y="16"
        width="22"
        height="16"
        rx="2.5"
        fill="none"
        stroke="var(--color-info)"
        strokeWidth="2.4"
      />
      <path
        d="m14 17.5 10 7.5 10-7.5"
        fill="none"
        stroke="var(--color-info)"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  ),
  success: (
    <svg viewBox="0 0 48 48" className="size-12 shrink-0" aria-hidden="true">
      <circle cx="24" cy="24" r="24" fill="var(--color-live-bg)" />
      <path
        d="M15 24.5 21 30.5 33.5 18"
        fill="none"
        stroke="var(--color-live-text)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  expired: (
    <svg viewBox="0 0 48 48" className="size-12 shrink-0" aria-hidden="true">
      <circle cx="24" cy="24" r="24" fill="var(--color-warn-bg)" />
      <circle
        cx="24"
        cy="24"
        r="11"
        fill="none"
        stroke="var(--color-warn-text)"
        strokeWidth="2.6"
      />
      <path
        d="M24 18v6.5l4 2.5"
        fill="none"
        stroke="var(--color-warn-text)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
  error: (
    <svg viewBox="0 0 48 48" className="size-12 shrink-0" aria-hidden="true">
      <circle cx="24" cy="24" r="24" fill="var(--color-danger-bg)" />
      <path
        d="M24 15v11"
        fill="none"
        stroke="var(--color-danger-text)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="24" cy="32.5" r="1.8" fill="var(--color-danger-text)" />
    </svg>
  ),
  pending: (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-info-bg text-info">
      <Spinner aria-hidden="true" role="presentation" className="size-6" />
    </span>
  ),
}

type AuthResultProps = {
  icon: keyof typeof icons
  title: string
  description?: string
  /** Botões (gap 8). */
  children?: ReactNode
}

/** Tela de estado (confira seu e-mail, sucesso, link expirado…). */
export function AuthResult({
  icon,
  title,
  description,
  children,
}: AuthResultProps) {
  return (
    <div className="flex flex-col gap-7" aria-live="polite">
      {icons[icon]}
      <AuthHeader title={title} description={description} />
      {children ? <div className="flex flex-wrap gap-2">{children}</div> : null}
    </div>
  )
}
