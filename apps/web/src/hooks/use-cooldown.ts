'use client'

import { useCallback, useEffect, useState } from 'react'

function secondsUntil(endsAt: number): number {
  return Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
}

/**
 * Contagem regressiva em segundos (ex.: "Reenviar em 0:42"). Começa cheia;
 * `restart` volta ao início. Conta pelo relógio (não acumula atraso de timer).
 */
export function useCooldown(seconds: number) {
  const [endsAt, setEndsAt] = useState(() => Date.now() + seconds * 1000)
  const [secondsLeft, setSecondsLeft] = useState(seconds)

  useEffect(() => {
    const timer = setInterval(() => {
      const left = secondsUntil(endsAt)
      setSecondsLeft(left)
      if (left === 0) clearInterval(timer)
    }, 250)
    return () => clearInterval(timer)
  }, [endsAt])

  const restart = useCallback(() => {
    setEndsAt(Date.now() + seconds * 1000)
    setSecondsLeft(seconds)
  }, [seconds])

  return { secondsLeft, restart }
}
