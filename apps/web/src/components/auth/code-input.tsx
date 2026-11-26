'use client'

import { REGEXP_ONLY_DIGITS } from 'input-otp'

import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from '@/components/ui/input-otp'

/** Caixa do Paper: 56x56 (48 no celular), raio 6, dígito mono 22/700. */
const slotClass =
  'size-12 rounded-sm border border-border bg-surface font-mono text-[22px] font-bold text-text first:rounded-sm first:border-l last:rounded-r-sm sm:size-14 dark:bg-fill-1 data-[active=true]:border-focus data-[active=true]:shadow-[0_0_0_3px_var(--color-info-bg)] data-[active=true]:ring-0 aria-invalid:border-danger aria-invalid:shadow-[0_0_0_3px_var(--color-danger-bg)]'

type CodeInputProps = {
  id: string
  /** Rótulo do campo (por padrão só para leitores de tela: as caixas não têm texto visível). */
  label: string
  /** Mostra o rótulo acima das caixas (texto 14/600), em vez de só para leitores de tela. */
  showLabel?: boolean
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  /** Mensagem de erro abaixo das caixas (também marca as caixas). */
  error?: string
  /** Foco ao montar (padrão: sim; desligue quando há um campo antes). */
  autoFocus?: boolean
}

/**
 * Código de 6 dígitos em caixas (`InputOTP` do shadcn dentro de um `Field`;
 * Paper AUTH-12 "Digitar código" e AUTH-13 "Login · Desafio"). Colar o
 * código inteiro preenche as 6 caixas.
 */
export function CodeInput({
  id,
  label,
  value,
  onChange,
  onBlur,
  error,
  autoFocus = true,
  showLabel = false,
}: CodeInputProps) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel
        htmlFor={id}
        className={showLabel ? 'text-sm font-semibold text-text' : 'sr-only'}
      >
        {label}
      </FieldLabel>
      <InputOTP
        id={id}
        maxLength={6}
        pattern={REGEXP_ONLY_DIGITS}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus={autoFocus}
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        containerClassName="justify-between"
      >
        <InputOTPGroup className="w-full justify-between gap-2">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <InputOTPSlot
              key={index}
              index={index}
              aria-invalid={error ? true : undefined}
              className={slotClass}
            />
          ))}
        </InputOTPGroup>
      </InputOTP>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </Field>
  )
}
