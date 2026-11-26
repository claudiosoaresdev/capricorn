import type { ComponentProps } from 'react'

import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

/** Link de texto das telas de entrada (`Button` `link` `inline`: 13/600, primary-text). */
export function AuthTextLink({
  className,
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Button variant="link" size="inline" asChild className={className}>
      <Link {...props} />
    </Button>
  )
}

/** Ação com cara de link (ex.: "Reenviar", "Usar código de recuperação"). */
export function AuthTextButton({
  type = 'button',
  ...props
}: Omit<ComponentProps<typeof Button>, 'variant' | 'size' | 'asChild'>) {
  return <Button type={type} variant="link" size="inline" {...props} />
}
