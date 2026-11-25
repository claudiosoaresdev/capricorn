import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

import { parseServerEnv } from '@capricorn/env/web'

import { noReferrerHeaders, securityHeaders } from './src/lib/security-headers'

// falha o build cedo se as variáveis do servidor forem inválidas
parseServerEnv(process.env)

const nextConfig: NextConfig = {
  // monorepo: o Next compila os pacotes do workspace que exportam .ts
  transpilePackages: [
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
