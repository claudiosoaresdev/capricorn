import type {
  HandleMessageInput,
  HandleMessagePort,
} from '../ports/inbound/handle-message.port.js'
import type { AgentBrainPort } from '../ports/outbound/agent-brain.port.js'
import type { ChatNotifierPort } from '../ports/outbound/chat-notifier.port.js'

export interface HandleMessageDeps {
  readonly brain: AgentBrainPort
  readonly notifier: ChatNotifierPort
}

export class HandleMessage implements HandleMessagePort {
  private readonly deps: HandleMessageDeps

  constructor(deps: HandleMessageDeps) {
    this.deps = deps
  }

  async execute(input: HandleMessageInput): Promise<string> {
    const reply = await this.deps.brain.reply(input.text)
    await this.deps.notifier.notify(reply)
    return reply
  }
}
