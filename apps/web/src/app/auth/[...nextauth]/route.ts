import { handlers } from '@/auth'

/**
 * Rotas do next-auth (sessão, CSRF, login com credenciais, sair). Não falam
 * com o resto da API: o navegador chama a API direto.
 */
export const { GET, POST } = handlers
