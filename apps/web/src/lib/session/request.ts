import type { NextRequest } from 'next/server'

import { parseServerEnv } from '../env'
import { crossSiteRejection } from './csrf'

/** 403 se o método muda estado e a requisição vem de outra origem. */
export function rejectCrossSite(request: NextRequest) {
  return crossSiteRejection(request, parseServerEnv(process.env).APP_URL)
}

/** Corpo JSON como objeto, ou `null` se não for um objeto JSON. */
export async function readJsonObject(
  request: NextRequest,
): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await request.json()
    return typeof data === 'object' && data !== null && !Array.isArray(data)
      ? (data as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/** Campo string do corpo (ou `undefined`). */
export function stringField(
  body: Record<string, unknown>,
  name: string,
): string | undefined {
  const value = body[name]
  return typeof value === 'string' ? value : undefined
}
