'use client'

import type { ReactNode } from 'react'

import { domAnimation, LazyMotion, m, MotionConfig } from 'motion/react'

import { usePathname } from '@/i18n/navigation'

type PageTransitionProps = {
  children: ReactNode
  className?: string
}

/**
 * Entrada de cada tela (fade + subida de 16px em 350 ms), no primeiro
 * carregamento e a cada troca de rota: a `key` do pathname remonta o bloco.
 * Com `prefers-reduced-motion` o `MotionConfig` tira o deslocamento e fica só
 * o fade.
 */
export function PageTransition({ children, className }: PageTransitionProps) {
  const pathname = usePathname()

  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
        <m.div
          key={pathname}
          className={className}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        >
          {children}
        </m.div>
      </LazyMotion>
    </MotionConfig>
  )
}
