import type { ProjectLinkCommand } from '@capricorn/agents'

import type { CloudLinkPort } from '../ports/outbound/cloud-link.port.js'
import type { ConfigStorePort } from '../ports/outbound/config-store.port.js'
import { FolderNotFoundError } from '../ports/outbound/folder-inspector.port.js'
import { replyError, replyOk } from './runner-reply.js'

export const LINK_FAILED = 'Não foi possível ligar a pasta ao projeto.'

/**
 * Guarda a ligação projeto → pasta no `runner.json`. Troca a entrada do mesmo `projectId`
 * ou da mesma pasta (sem duplicar). Pasta que sumiu (o `save` recusa) → `folder_not_found`.
 */
export class LinkProject {
  constructor(
    private readonly deps: {
      config: ConfigStorePort
      link: Pick<CloudLinkPort, 'send'>
    },
  ) {}

  async execute(command: ProjectLinkCommand): Promise<void> {
    const { requestId, projectId, companyId, path } = command.payload
    try {
      const current = await this.deps.config.load()
      await this.deps.config.save({
        ...current,
        projects: [
          ...current.projects.filter(
            (project) =>
              project.projectId !== projectId && project.path !== path,
          ),
          { projectId, companyId, path },
        ],
      })
      this.deps.link.send(replyOk(requestId, {}))
    } catch (error) {
      this.deps.link.send(
        replyError(
          requestId,
          error,
          [FolderNotFoundError],
          'link_failed',
          LINK_FAILED,
        ),
      )
    }
  }
}
