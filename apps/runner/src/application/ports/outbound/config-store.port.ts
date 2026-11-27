import type { RunnerConfig } from '../../../domain/runner-config.js'

/** Configuração local do runner (`~/.capricorn/runner.json`). */
export interface ConfigStorePort {
  /** Lê a config; na primeira leitura cria e grava uma com `runnerId` novo. */
  load(): Promise<RunnerConfig>
  /** Grava a config. Falha se algum projeto apontar para uma pasta que não existe. */
  save(config: RunnerConfig): Promise<void>
}
