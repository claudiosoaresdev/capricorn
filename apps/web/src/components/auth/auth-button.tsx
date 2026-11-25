import type { ComponentProps } from 'react'

import { cn } from 'cn'

import { Button } from '@/components/ui/button'

const tones = {
  primary:
    'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed',
  secondary:
    'border-border bg-transparent text-text hover:bg-tint-hover active:bg-tint-pressed dark:border-border dark:bg-transparent dark:hover:bg-tint-hover',
}

type AuthButtonProps = ComponentProps<typeof Button> & {
  tone?: keyof typeof tones
}

/** Botão das telas de entrada (Paper): 40px, texto 14/600, raio 6. */
export function AuthButton({
  tone = 'primary',
  className,
  ...props
}: AuthButtonProps) {
  return (
    <Button
      variant={tone === 'primary' ? 'default' : 'outline'}
      className={cn(
        'h-10 gap-2 px-4 text-base font-semibold',
        tones[tone],
        className,
      )}
      {...props}
    />
  )
}
