import { trustedClientIp } from '../client-ip'
import { parseServerEnv } from '../env'

/** Resposta da API como chegou (o BFF repassa o texto sem mexer). */
export type ApiResult = { status: number; headers: Headers; text: string }

/** A API não respondeu (rede, DNS, porta fechada). */
export class ApiUnreachableError extends Error {
  constructor(options?: ErrorOptions) {
    super('API indisponível', options)
    this.name = 'ApiUnreachableError'
  }
}

/** Do navegador só seguem estes; cookies e Host nunca vão para a API. */
const FORWARDED_HEADERS = ['accept-language', 'user-agent']

type CallApiOptions = {
  method?: string
  /** Cabeçalhos da requisição do navegador (IP confiável, UA, idioma). */
  incoming: Headers
  accessToken?: string
  /** Corpo JSON (rotas de sessão). */
  json?: unknown
  /** Corpo cru (BFF), com o content-type original. */
  body?: BodyInit
  contentType?: string | null
}

/** Chamada do servidor do Next para a API (`API_URL`). */
export async function callApi(
  path: string,
  {
    method = 'GET',
    incoming,
    accessToken,
    json,
    body,
    contentType,
  }: CallApiOptions,
): Promise<ApiResult> {
  const env = parseServerEnv(process.env)
  const headers = new Headers({ accept: 'application/json' })
  for (const name of FORWARDED_HEADERS) {
    const value = incoming.get(name)
    if (value) headers.set(name, value)
  }
  const ip = trustedClientIp(incoming, env)
  if (ip) headers.set('x-forwarded-for', ip)
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`)

  let payload: BodyInit | undefined = body
  if (json !== undefined) {
    payload = JSON.stringify(json)
    headers.set('content-type', 'application/json')
  } else if (body !== undefined && contentType) {
    headers.set('content-type', contentType)
  }

  let response: Response
  try {
    response = await fetch(new URL(path, env.API_URL), {
      method,
      headers,
      body: payload,
      cache: 'no-store',
      redirect: 'manual',
    })
  } catch (error) {
    throw new ApiUnreachableError({ cause: error })
  }
  return {
    status: response.status,
    headers: response.headers,
    text: await response.text(),
  }
}

/** Corpo JSON da resposta, ou `null` (vazio / não JSON). */
export function apiData(result: ApiResult): unknown {
  if (!result.text) return null
  try {
    return JSON.parse(result.text) as unknown
  } catch {
    return null
  }
}

/** `code` dos erros da API (`{ code, message }`). */
export function apiErrorCode(result: ApiResult): string | undefined {
  const data = apiData(result)
  if (typeof data === 'object' && data !== null && 'code' in data) {
    return typeof data.code === 'string' ? data.code : undefined
  }
  return undefined
}
