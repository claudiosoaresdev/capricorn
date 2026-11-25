import type {
  AuditEvent,
  AuditLog,
} from '../application/ports/audit-log.port.ts'

export class RecordingAuditLog implements AuditLog {
  readonly events: AuditEvent[] = []

  record(event: AuditEvent): Promise<void> {
    this.events.push(event)
    return Promise.resolve()
  }
}
