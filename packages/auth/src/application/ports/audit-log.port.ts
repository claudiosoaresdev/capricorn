export interface AuditEvent {
  companyId?: string
  actorType: 'person' | 'agent' | 'system'
  actorId?: string
  action: string
  subjectType?: string
  subjectId?: string
  outcome: 'success' | 'denied' | 'asked'
  metadata?: Record<string, unknown>
  ip?: string
}

export interface AuditLog {
  record(event: AuditEvent): Promise<void>
}
