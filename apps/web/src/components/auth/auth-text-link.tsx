import type { ComponentProps } from 'react'

import { cn } from 'cn'

import { Link } from '@/i18n/navigation'

/** Link de texto das telas de entrada (13/600, primary-text). */
export const authTextLinkClass =
  'rounded-xs text-sm font-semibold text-primary-text underline-offset-4 outline-none hover:underline focus-visible:underline'

export function AuthTextLink({
  className,
  ...props
}: ComponentProps<typeof Link>) {
  return <Link className={cn(authTextLinkClass, className)} {...props} />
}
