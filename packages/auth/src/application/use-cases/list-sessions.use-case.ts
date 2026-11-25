import type { Session } from '../../domain/entities.ts'
import type { AuthDeps } from '../ports/auth-deps.port.ts'

export interface DeviceSession {
  id: string
  deviceName: string
  deviceKind: Session['deviceKind']
  lastUsedAt: Date
  current: boolean
}

export class ListSessions {
  private readonly deps: AuthDeps

  constructor(deps: AuthDeps) {
    this.deps = deps
  }

  async execute(input: {
    userId: string
    currentSessionId: string
  }): Promise<DeviceSession[]> {
    const active = await this.deps.sessions.listActiveForUser(
      input.userId,
      this.deps.clock.now(),
    )
    return active
      .sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime())
      .map((session) => ({
        id: session.id,
        deviceName: session.deviceName,
        deviceKind: session.deviceKind,
        lastUsedAt: session.lastUsedAt,
        current: session.id === input.currentSessionId,
      }))
  }
}
