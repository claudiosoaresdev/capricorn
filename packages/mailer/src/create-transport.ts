import { Resend } from 'resend'

import { createEtherealTransport } from './transports/ethereal.transport.ts'
import { InMemoryTransport } from './transports/in-memory.transport.ts'
import { ResendTransport } from './transports/resend.transport.ts'
import type { MailTransport } from './types.ts'

export type TransportConfig =
  | { kind: 'resend'; apiKey: string }
  | { kind: 'ethereal'; user?: string; pass?: string }
  | { kind: 'memory' }

export interface TransportFactories {
  resend: (apiKey: string) => MailTransport
  ethereal: (credentials?: {
    user: string
    pass: string
  }) => Promise<MailTransport>
}

const defaultFactories: TransportFactories = {
  resend: (apiKey) => new ResendTransport(new Resend(apiKey)),
  ethereal: (credentials) => createEtherealTransport(credentials),
}

export async function createTransport(
  config: TransportConfig,
  factories: TransportFactories = defaultFactories,
): Promise<MailTransport> {
  switch (config.kind) {
    case 'resend':
      return factories.resend(config.apiKey)
    case 'ethereal':
      return factories.ethereal(
        config.user !== undefined && config.pass !== undefined
          ? { user: config.user, pass: config.pass }
          : undefined,
      )
    case 'memory':
      return new InMemoryTransport()
  }
}
