import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

import { parseServerEnv } from './src/lib/env'
import { noReferrerHeaders } from './src/lib/security-headers'

const env = parseServerEnv(process.env)

const nextConfig: NextConfig = {
  // monorepo: o Next compila os pacotes do workspace que exportam .ts
  transpilePackages: ['@capricorn/design-tokens'],
  async headers() {
    return noReferrerHeaders()
  },
  async rewrites() {
    return [
      {
        // navegador → API sem CORS; next-auth (servidor) chama API_URL direto
        source: '/api/backend/:path*',
        destination: `${env.API_URL}/:path*`,
      },
    ]
  },
}

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

export default withNextIntl(nextConfig)
