import { buildApp } from './adapters/inbound/http/build-app.js'
import { createContainer } from './config/container.js'
import { loadConfig } from './config/env.js'

const config = loadConfig(process.env)
// Prisma, cripto real e o mailer do MAIL_TRANSPORT: tudo montado no container.
const container = await createContainer(config)
const app = await buildApp({ config, container })

try {
  await app.listen({ host: config.host, port: config.port })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
