'use client'

import { type ComponentProps, useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'

type PasswordInputProps = Omit<
  ComponentProps<typeof InputGroupInput>,
  'type' | 'size'
>

/**
 * Senha com "Mostrar"/"Ocultar" (`InputGroup` do shadcn, 40px); escondida, o
 * texto é mono com tracking.
 */
export function PasswordInput({ className, id, ...props }: PasswordInputProps) {
  const t = useTranslations('auth.password')
  const [visible, setVisible] = useState(false)

  return (
    <InputGroup className="h-10">
      <InputGroupInput
        id={id}
        type={visible ? 'text' : 'password'}
        size="lg"
        className={cn(!visible && 'font-mono tracking-[0.1em]', className)}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          aria-controls={id}
          aria-label={visible ? t('hideLabel') : t('showLabel')}
          onClick={() => setVisible((value) => !value)}
          className="text-xs font-semibold"
        >
          {visible ? t('hide') : t('show')}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}
