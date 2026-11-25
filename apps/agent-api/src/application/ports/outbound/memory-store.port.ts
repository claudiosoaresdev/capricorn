/** Memória de longo prazo do agente (perfil, preferências, fatos). */
export interface MemoryStorePort {
  remember(key: string, value: string): Promise<void>
  recall(key: string): Promise<string | undefined>
}
