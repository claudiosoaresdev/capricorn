#!/usr/bin/env node
import { createContainer } from '../../../config/container.js'
import { runCli } from './commands.js'

/**
 * SIGINT/SIGTERM desligam o runner; ligado só quando o `start` sobe (não prende o `login`).
 * Fica escutando depois do primeiro sinal: no `npm run dev` pelo turbo o Ctrl+C chega
 * mais de uma vez (grupo de processos + repasse do npm), e um `once` deixaria o segundo
 * sinal matar o processo no meio do desligamento (execuções esperando a Sua vez, fila
 * de eventos).
 */
const processStopSignal = () => {
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  return controller.signal
}

process.exitCode = await runCli(
  process.argv.slice(2),
  createContainer({ stopSignal: processStopSignal }),
)
