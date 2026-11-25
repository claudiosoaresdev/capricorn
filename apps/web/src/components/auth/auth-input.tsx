import type { ComponentProps } from 'react'

import { cn } from 'cn'

/**
 * Campo das telas de entrada (Paper): 40px, raio 6, borda `border`; foco =
 * borda `focus` + anel 3px `info-bg`; erro = borda `danger` + anel `danger-bg`.
 * No escuro o fundo é fill-1.
 */
export const authInputClass =
  'h-10 w-full min-w-0 rounded-sm border border-border bg-surface px-3 text-base text-text transition-[border-color,box-shadow] outline-none placeholder:text-text-placeholder hover:border-border-hover focus-visible:border-focus focus-visible:shadow-[0_0_0_3px_var(--color-info-bg)] disabled:opacity-60 aria-invalid:border-danger aria-invalid:shadow-[0_0_0_3px_var(--color-danger-bg)] dark:bg-fill-1'

export function AuthInput({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(authInputClass, className)} {...props} />
}
