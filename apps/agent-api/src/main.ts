import { buildApp } from './adapters/inbound/http/build-app.js'
import { createContainer } from './config/container.js'
import { loadConfig } from './config/env.js'

const config = loadConfig(process.env)
const app = await buildApp({ config, container: createContainer(config) })

try {
  await app.listen({ host: config.host, port: config.port })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
