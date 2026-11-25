import 'next-auth'
import 'next-auth/jwt'

declare module 'next-auth' {
  interface Session {
    /** Access token da API (JWT de 15 min), para o axios do navegador. */
    accessToken?: string
    /** Vencimento do access token (epoch em ms). */
    expiresAt?: number
    /** Código da API quando a sessão acabou (renovação recusada). */
    error?: string
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    accessToken?: string
    /** Refresh token opaco e rotativo: fica só no cookie criptografado. */
    refreshToken?: string
    sessionId?: string
    expiresAt?: number
    error?: string
  }
}
