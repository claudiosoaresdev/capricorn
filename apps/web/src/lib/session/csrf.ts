import { NextResponse } from 'next/server'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Mesma origem: `Origin` igual à origem do app (APP_URL ou, sem ela, a da
 * própria requisição) ou, sem `Origin`, `Sec-Fetch-Site: same-origin`.
 */
export function isSameOrigin(request: Request, appOrigin?: string): boolean {
  const expected = appOrigin ?? new URL(request.url).origin
  const origin = request.headers.get('origin')
  if (origin !== null) return origin === expected
  return request.headers.get('sec-fetch-site') === 'same-origin'
}

/**
 * CSRF dos route handlers de sessão e do BFF: método que muda estado vindo de
 * outra origem → 403. Os cookies já são SameSite=Lax; isto fecha o resto
 * (subdomínios irmãos, navegadores sem SameSite).
 */
export function crossSiteRejection(
  request: Request,
  appOrigin?: string,
): NextResponse | null {
  if (SAFE_METHODS.has(request.method)) return null
  if (isSameOrigin(request, appOrigin)) return null
  return NextResponse.json(
    { code: 'forbidden', message: 'Origem não permitida.' },
    { status: 403 },
  )
}
