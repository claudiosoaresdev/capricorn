import { loadApiConfig } from '@capricorn/env/api'

import { buildApp } from './adapters/inbound/http/build-app.js'
import { createContainer } from './config/container.js'

const config = loadApiConfig(process.env)
// Prisma, cripto real e o mailer do MAIL_TRANSPORT: tudo montado no container.
const container = await createContainer(config)
const app = await buildApp({ config, container })

// Encerramento limpo: `app.close()` dispara o onClose, que desconecta o Prisma.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    app
      .close()
      .then(() => process.exit(0))
      .catch((error: unknown) => {
        app.log.error(error, 'falha ao encerrar a API')
        process.exit(1)
      })
  })
}

try {
  await app.listen({ host: config.host, port: config.port })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
