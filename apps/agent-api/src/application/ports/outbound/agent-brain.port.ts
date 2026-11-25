/** Cérebro conversacional do agente (hoje stub; depois Mastra). */
export interface AgentBrainPort {
  reply(message: string): Promise<string>
}
