import { AxiosError, AxiosHeaders } from 'axios'

/** Erro do axios como a API responde: `{ code, message }`. */
export function apiError(
  status: number,
  code: string,
  headers: Record<string, string> = {},
  extra: Record<string, unknown> = {},
): AxiosError {
  const config = { headers: new AxiosHeaders() }
  return new AxiosError('falhou', undefined, config, undefined, {
    status,
    statusText: '',
    headers,
    config,
    data: { code, message: 'mensagem da API', ...extra },
  })
}
