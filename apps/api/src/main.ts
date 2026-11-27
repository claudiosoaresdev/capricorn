import { loadApiConfig } from '@capricorn/env/api'

import { buildApp } from './adapters/inbound/http/build-app.js'
import { startApprovalSweeper } from './adapters/inbound/jobs/approval-sweeper.js'
import { createContainer } from './config/container.js'

const config = loadApiConfig(process.env)
// Prisma, cripto real e o mailer do MAIL_TRANSPORT: tudo montado no container.
const container = await createContainer(config)
const app = await buildApp({ config, container })
// Varredor do Sua vez: só aqui (os testes montam o app sem ele); para junto com o app.
const sweeper = startApprovalSweeper(
  container.agents.processDueApprovals,
  undefined,
  app.log,
)
// Os onClose do mesmo nível rodam do último para o primeiro: este (registrado depois do
// buildApp) espera a rodada em andamento antes do container desconectar o Prisma.
app.addHook('onClose', async () => {
  await sweeper.stop()
})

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
