import { warnIfNoClientIpSource } from '@capricorn/env/web'

/** Roda uma vez na subida do servidor do Next (`next start`/`next dev`). */
export function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    warnIfNoClientIpSource(process.env)
  }
}
