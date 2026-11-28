import type { FolderInspectCommand } from '@capricorn/agents'

import type { CloudLinkPort } from '../ports/outbound/cloud-link.port.js'
import type { ConfigStorePort } from '../ports/outbound/config-store.port.js'
import {
  type FolderInspectorPort,
  FolderNotFoundError,
} from '../ports/outbound/folder-inspector.port.js'
import { replyError, replyOk } from './runner-reply.js'

export const INSPECT_FAILED = 'Não foi possível ler a pasta.'

/** Lê a pasta escolhida; os projetos deste runner entram como `linked`. */
export class InspectFolder {
  constructor(
    private readonly deps: {
      inspector: FolderInspectorPort
      config: ConfigStorePort
      link: Pick<CloudLinkPort, 'send'>
    },
  ) {}

  async execute(command: FolderInspectCommand): Promise<void> {
    const { requestId, path } = command.payload
    try {
      const { projects } = await this.deps.config.load()
      const inspection = await this.deps.inspector.inspect(path, projects)
      this.deps.link.send(replyOk(requestId, inspection))
    } catch (error) {
      this.deps.link.send(
        replyError(
          requestId,
          error,
          [FolderNotFoundError],
          'inspect_failed',
          INSPECT_FAILED,
        ),
      )
    }
  }
}
