'use client'

import { type ComponentProps, useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'

import { authInputClass } from './auth-input'

type PasswordInputProps = Omit<ComponentProps<'input'>, 'type'>

/** Senha com "Mostrar"/"Ocultar"; escondida, o texto é mono com tracking. */
export function PasswordInput({ className, id, ...props }: PasswordInputProps) {
  const t = useTranslations('auth.password')
  const [visible, setVisible] = useState(false)

  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        className={cn(
          authInputClass,
          'pr-20',
          !visible && 'font-mono tracking-[0.1em]',
          className,
        )}
        {...props}
      />
      <button
        type="button"
        aria-controls={id}
        aria-label={visible ? t('hideLabel') : t('showLabel')}
        onClick={() => setVisible((value) => !value)}
        className="absolute inset-y-0 right-0 rounded-r-sm px-3 text-xs font-semibold text-text-muted outline-none hover:text-text focus-visible:text-text focus-visible:underline"
      >
        {visible ? t('hide') : t('show')}
      </button>
    </div>
  )
}
