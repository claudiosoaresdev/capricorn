import { type NextRequest, NextResponse } from 'next/server'

import { resolveEmailLink } from '@/lib/email-links'

/**
 * Entrada dos links dos e-mails. Redireciona para a página sem prefixo de
 * locale; o proxy do next-intl escolhe o idioma (cookie/Accept-Language).
 * Alvo desconhecido vai para a raiz.
 */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<'/l/[target]'>,
) {
  const { target } = await params
  const path = resolveEmailLink(target, request.nextUrl.search) ?? '/'
  return NextResponse.redirect(new URL(path, request.nextUrl.origin), 307)
}
