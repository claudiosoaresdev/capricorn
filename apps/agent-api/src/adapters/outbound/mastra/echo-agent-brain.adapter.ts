import type { AgentBrainPort } from '../../../application/ports/outbound/agent-brain.port.js'

/**
 * Cérebro provisório. Quando o Mastra entrar, crie `MastraAgentBrain`
 * nesta pasta implementando a mesma porta e troque no container.
 */
export class EchoAgentBrain implements AgentBrainPort {
  async reply(message: string): Promise<string> {
    return `Recebi: ${message}`
  }
}
