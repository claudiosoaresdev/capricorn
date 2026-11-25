import type { ComponentProps } from 'react'

import { cn } from 'cn'

import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

/** Ajustes do `Button` `link` para o link de texto do Paper (13/600, primary-text). */
const textLinkClass =
  'h-auto rounded-xs p-0 text-sm font-semibold text-primary-text'

/** Link de texto das telas de entrada (`Button` `link` do shadcn). */
export function AuthTextLink({
  className,
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Button variant="link" asChild className={cn(textLinkClass, className)}>
      <Link {...props} />
    </Button>
  )
}

/** Ação com cara de link (ex.: "Reenviar", "Usar código de recuperação"). */
export function AuthTextButton({
  className,
  type = 'button',
  ...props
}: Omit<ComponentProps<typeof Button>, 'variant' | 'size' | 'asChild'>) {
  return (
    <Button
      type={type}
      variant="link"
      className={cn(textLinkClass, className)}
      {...props}
    />
  )
}
