import type { CloudCommand, RunnerEvent } from '@capricorn/agents'

/** Saída para um runner conectado (o socket do gateway). */
export interface RunnerConnection {
  send(command: CloudCommand): void
}

export type RunEventListener = (event: RunnerEvent) => void

/**
 * Ponto de encontro em memória entre o gateway dos runners e os clientes: eventos das
 * execuções ao vivo (`publish`/`subscribe`) e os runners conectados agora (`attach`/`send`).
 * A v1 roda uma instância só da API (como na spec de autenticação); com mais de uma, isto
 * vira um pub/sub externo.
 */
export class RunHub {
  private readonly listeners = new Map<string, Set<RunEventListener>>()
  private readonly connections = new Map<string, RunnerConnection>()

  publish(runId: string, event: RunnerEvent): void {
    for (const listener of [...(this.listeners.get(runId) ?? [])]) {
      try {
        listener(event)
      } catch {
        // um assinante quebrado (cliente que caiu) não derruba os outros nem o gateway
      }
    }
  }

  subscribe(runId: string, listener: RunEventListener): () => void {
    const listeners = this.listeners.get(runId) ?? new Set()
    listeners.add(listener)
    this.listeners.set(runId, listeners)
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0) this.listeners.delete(runId)
    }
  }

  isOnline(runnerId: string): boolean {
    return this.connections.has(runnerId)
  }

  /** Entrega na hora se o runner está conectado; `false` se offline (o comando fica na fila). */
  send(runnerId: string, command: CloudCommand): boolean {
    const connection = this.connections.get(runnerId)
    if (!connection) return false
    try {
      connection.send(command)
      return true
    } catch {
      return false
    }
  }

  /**
   * Registra o runner como conectado. Uma conexão nova do mesmo runner substitui a antiga; o
   * `detach` devolvido só tira a conexão que registrou (fechar a antiga não derruba a nova).
   */
  attach(runnerId: string, connection: RunnerConnection): () => void {
    this.connections.set(runnerId, connection)
    return () => {
      if (this.connections.get(runnerId) === connection) {
        this.connections.delete(runnerId)
      }
    }
  }
}
