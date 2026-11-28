import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { createWebEnv } from '@capricorn/env/web'

import { noReferrerHeaders, securityHeaders } from './src/lib/security-headers'

// o .env do monorepo fica na raiz (o Next só lê o da pasta do app); variável
// já definida no ambiente vence a do arquivo
const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url))
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv)

// falha o build cedo se as variáveis do servidor forem inválidas
createWebEnv(process.env)

const nextConfig: NextConfig = {
  // monorepo: o Next compila os pacotes do workspace que exportam .ts
  transpilePackages: [
    '@capricorn/agents',
    '@capricorn/design-tokens',
    '@capricorn/authz',
    '@capricorn/env',
  ],
  async headers() {
    return [...securityHeaders(), ...noReferrerHeaders()]
  },
}

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

export default withNextIntl(nextConfig)
