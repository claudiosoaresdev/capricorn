#!/usr/bin/env node
import { createContainer } from '../../../config/container.js'
import { runCli } from './commands.js'

/** SIGINT/SIGTERM desligam o runner; ligado só quando o `start` sobe (não prende o `login`). */
const processStopSignal = () => {
  const controller = new AbortController()
  const stop = () => controller.abort()
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  return controller.signal
}

process.exitCode = await runCli(
  process.argv.slice(2),
  createContainer({ stopSignal: processStopSignal }),
)
