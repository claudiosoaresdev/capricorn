import type { CloudCommand, RunnerEvent } from '@capricorn/agents'

/**
 * Evento runner → nuvem sem o envelope: quem liga com a nuvem cria o envelope (com `id` novo)
 * em cada `send`. `ack` e `runner.hello` são do próprio link.
 */
export type RunEventPayload = Extract<
  RunnerEvent,
  { type: 'run.started' | 'run.delta' | 'run.tool' | 'run.finished' }
>['payload']

/** Perfil da memória atualizado pelo agente (`agent.profile`), sem o envelope. Não tem `seq`. */
export type AgentProfilePayload = Extract<
  RunnerEvent,
  { type: 'agent.profile' }
>['payload']

/** Pedido de aprovação do agente (`approval.requested`), sem o envelope. Não tem `seq`. */
export type ApprovalRequestedPayload = Extract<
  RunnerEvent,
  { type: 'approval.requested' }
>['payload']

/** Resposta a um pedido da nuvem (`runner.reply`), sem o envelope. Não tem `seq`. */
export type RunnerReplyPayload = Extract<
  RunnerEvent,
  { type: 'runner.reply' }
>['payload']

/**
 * O que as tools de plano e do feed produzem (`plan.proposed`, `feed.post`, `task.subtasks`, `task.complete`),
 * sem o envelope. Não têm `seq`; as tools já validaram com o schema do evento.
 */
export type PlanEventPayload = Extract<
  RunnerEvent,
  { type: 'plan.proposed' | 'feed.post' | 'task.subtasks' | 'task.complete' }
>['payload']

/** Tudo o que passa pelo outbox: reenviado até a nuvem confirmar com `ack`. */
export type OutboxEventPayload =
  | RunEventPayload
  | AgentProfilePayload
  | ApprovalRequestedPayload
  | RunnerReplyPayload
  | PlanEventPayload

/** `CloudCommand` já é o envelope (`{ id, type, payload }`) validado pelo schema. */
export type CommandHandler = (command: CloudCommand) => Promise<void>

/** Ligação com a nuvem (WebSocket com a API). */
export interface CloudLinkPort {
  /** Envia (ou guarda até reconectar) um evento; reenvia até a nuvem confirmar com `ack`. */
  send(event: OutboxEventPayload): void
  /** Quem trata os comandos da nuvem. O `ack` do comando sai depois que o handler resolve. */
  onCommand(handler: CommandHandler): void
  /** Abre a ligação; resolve na primeira conexão aceita. */
  connect(): Promise<void>
  close(): Promise<void>
}
