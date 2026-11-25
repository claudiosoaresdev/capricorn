/**
 * Cabeçalho das respostas 401 do BFF/rotas de sessão quando a sessão acabou
 * (valor = código da API, ex.: `refresh_reuse`). Só ele faz o cliente mandar
 * a pessoa para o login: um 401 de link inválido não leva o cabeçalho.
 */
export const SESSION_ENDED_HEADER = 'x-session-ended'
