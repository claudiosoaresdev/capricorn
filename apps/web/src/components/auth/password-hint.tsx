'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { FieldDescription } from '@/components/ui/field'
import { PASSWORD_MIN_CHARS, passwordChars } from '@/lib/validation/auth'

/**
 * Contador sob a senha (`FieldDescription` do shadcn): ponto `warn` até 12
 * caracteres, depois "pronta". O contador não é região viva (anunciaria cada
 * tecla); um texto oculto anuncia só quando a senha chega ao mínimo.
 */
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
    <>
      <FieldDescription
        id={id}
        className="flex items-center gap-1.5 text-xs text-text-muted nth-last-2:mt-0"
      >
        <span
          aria-hidden="true"
          className={cn(
            'size-1.5 shrink-0 rounded-full',
            ready ? 'bg-live-text' : 'bg-warn',
          )}
        />
        {ready ? t('ready', { count }) : t('counter', { count })}
      </FieldDescription>
      <span role="status" className="sr-only">
        {ready ? t('minReached') : ''}
      </span>
    </>
  )
}
