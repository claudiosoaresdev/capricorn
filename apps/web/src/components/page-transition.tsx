'use client'

import { type ReactNode, useEffect } from 'react'

import { domAnimation, LazyMotion, m, useReducedMotion } from 'motion/react'

import { usePathname } from '@/i18n/navigation'

/**
 * Só anima depois da primeira tela: o HTML do servidor e a hidratação saem
 * visíveis (nada de `opacity: 0` esperando o JS); as navegações seguintes
 * entram com o fade.
 */
let navigated = false

type PageTransitionProps = {
  children: ReactNode
  className?: string
}

/**
 * Entrada curta (180 ms, fade + 6px) a cada troca de rota. Com
 * `prefers-reduced-motion` a tela troca sem animação.
 */
export function PageTransition({ children, className }: PageTransitionProps) {
  const pathname = usePathname()
  const reduceMotion = useReducedMotion()
  const animate = navigated && !reduceMotion

  useEffect(() => {
    navigated = true
  }, [])

  return (
    <LazyMotion features={domAnimation} strict>
      <m.div
        key={pathname}
        className={className}
        initial={animate ? { opacity: 0, y: 6 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
      >
        {children}
      </m.div>
    </LazyMotion>
  )
}
