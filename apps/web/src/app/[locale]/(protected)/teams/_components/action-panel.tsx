'use client'

import type { FormEvent, ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { XIcon } from 'lucide-react'

import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import { RadioGroupItem } from '@/components/ui/radio-group'
import { apiErrorMessage, errorMessageKey } from '@/lib/api/errors'

export const eyebrow =
  'font-mono text-2xs font-medium tracking-[0.14em] text-text-muted uppercase'

/**
 * Painel de ação no lugar do painel do squad (Paper "Painel · Squad" de Nova
 * equipe, Novo squad, Trocar líder e Mover agente): topo com o rótulo em
 * maiúsculas e o "X", o formulário e, no rodapé, a ação e "Cancelar".
 */
export function ActionPanel({
  label,
  eyebrowText,
  submitLabel,
  submitDisabled,
  error,
  onSubmit,
  onClose,
  children,
}: {
  /** Nome acessível do painel. */
  label: string
  eyebrowText: string
  submitLabel: string
  submitDisabled: boolean
  /** Falha da API sem campo próprio (a mensagem da API, senão a genérica). */
  error?: unknown
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}) {
  const t = useTranslations('teams.actions')
  const common = useTranslations('common')

  function submit(event: FormEvent) {
    event.preventDefault()
    onSubmit()
  }

  return (
    <aside
      aria-label={label}
      className="flex shrink-0 flex-col border-t border-border bg-surface lg:sticky lg:top-14 lg:h-[calc(100svh-3.5rem)] lg:w-panel lg:self-start lg:border-t-0 lg:border-l"
    >
      <form
        noValidate
        onSubmit={submit}
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="flex h-14 shrink-0 items-center border-b border-divider px-5">
          <p className={cn(eyebrow, 'flex-1')}>{eyebrowText}</p>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onClose}
            aria-label={t('close')}
            className="text-text-muted hover:text-text"
          >
            <XIcon aria-hidden="true" className="size-3.5" />
          </Button>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5">
          {error ? (
            <FormAlert>
              {apiErrorMessage(error) ?? common(errorMessageKey(error))}
            </FormAlert>
          ) : null}
          {children}
        </div>

        <div
          data-slot="action-panel-footer"
          className="sticky bottom-0 flex shrink-0 items-center gap-2 border-t border-divider bg-surface px-5 py-4"
        >
          <Button
            type="submit"
            disabled={submitDisabled}
            className="h-8 px-3.5 text-sm font-semibold"
          >
            {submitLabel}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="h-8 bg-surface px-3 text-sm font-semibold text-text"
          >
            {t('cancel')}
          </Button>
        </div>
      </form>
    </aside>
  )
}

/**
 * Uma opção em cartão com rádio (Paper: 18px, anel de 1,5px; marcada = anel
 * de 5px na cor primária, fundo tint-selected e borda primária; desligada =
 * borda divider e texto disabled).
 */
export function ChoiceOption({
  value,
  disabled,
  className,
  children,
}: {
  value: string
  disabled?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center gap-3 rounded-md border border-border px-3.5 py-3 has-disabled:cursor-not-allowed has-disabled:border-divider has-data-[state=checked]:border-primary has-data-[state=checked]:bg-tint-selected has-data-[state=checked]:ring-[0.5px] has-data-[state=checked]:ring-primary',
        className,
      )}
    >
      <RadioGroupItem
        value={value}
        disabled={disabled}
        className="size-[18px] border-[1.5px] border-border-hover disabled:border-border disabled:opacity-100 data-[state=checked]:border-[5px] data-[state=checked]:border-primary data-[state=checked]:bg-surface *:data-[slot=radio-group-indicator]:hidden"
      />
      {children}
    </label>
  )
}

/** Caixa de nota do painel (info, relógio ou coroa; `warn` em amarelo). */
export function PanelNote({
  icon,
  tone = 'muted',
  children,
}: {
  icon: ReactNode
  tone?: 'muted' | 'warn'
  children: ReactNode
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2.5 rounded-md px-3.5 py-3 text-sm font-medium [&_svg]:size-4 [&_svg]:shrink-0',
        tone === 'warn'
          ? 'bg-warn-bg text-warn-text'
          : 'bg-fill-1 text-text [&_svg]:text-text-muted',
      )}
    >
      {icon}
      <p>{children}</p>
    </div>
  )
}
