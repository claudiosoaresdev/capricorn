/** Rotas do next-auth (`src/app/auth/[...nextauth]`), fora de `/api`. */
export const AUTH_BASE_PATH = '/auth'

/** Cookie httpOnly com o desafio das duas etapas entre o login e o código. */
export const CHALLENGE_COOKIE = 'cap_mfa'
