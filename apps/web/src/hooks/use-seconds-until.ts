'use client'

import { useEffect, useState } from 'react'

import { secondsUntil } from '@/lib/countdown'

/**
 * Segundos até `isoDate`, atualizados pelo relógio (ex.: "vale por 1:48").
 * `null` → 0. Um instante novo recomeça a contagem.
 */
export function useSecondsUntil(isoDate: string | null): number {
  const [state, setState] = useState(() => ({
    isoDate,
    left: isoDate ? secondsUntil(isoDate) : 0,
  }))
  // instante novo: recalcula já no render (sem esperar o próximo tique)
  if (state.isoDate !== isoDate) {
    setState({ isoDate, left: isoDate ? secondsUntil(isoDate) : 0 })
  }

  useEffect(() => {
    if (!isoDate) return
    const timer = setInterval(() => {
      const left = secondsUntil(isoDate)
      setState((current) =>
        current.isoDate === isoDate && current.left !== left
          ? { isoDate, left }
          : current,
      )
      if (left === 0) clearInterval(timer)
    }, 250)
    return () => clearInterval(timer)
  }, [isoDate])

  return state.isoDate === isoDate ? state.left : 0
}
