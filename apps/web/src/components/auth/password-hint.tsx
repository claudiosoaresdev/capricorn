'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { PASSWORD_MIN_CHARS, passwordChars } from '@/lib/validation/auth'

/** Contador sob a senha: ponto `warn` até 12 caracteres, depois "pronta". */
export function PasswordHint({
  id,
  password,
}: {
  id: string
  password: string
}) {
  const t = useTranslations('auth.password')
  const count = passwordChars(password)
  const ready = count >= PASSWORD_MIN_CHARS

  return (
    <p
      id={id}
      aria-live="polite"
      className="flex items-center gap-1.5 text-xs text-text-muted"
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          ready ? 'bg-live-text' : 'bg-warn',
        )}
      />
      {ready ? t('ready', { count }) : t('counter', { count })}
    </p>
  )
}
