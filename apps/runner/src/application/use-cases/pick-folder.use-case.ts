import type { FolderPickCommand } from '@capricorn/agents'

import type { CloudLinkPort } from '../ports/outbound/cloud-link.port.js'
import {
  type FolderPickerPort,
  FolderPickerUnavailableError,
} from '../ports/outbound/folder-picker.port.js'
import { replyError, replyOk } from './runner-reply.js'

export const PICK_FAILED = 'Não foi possível abrir o seletor de pastas.'

/** Abre o seletor de pastas do sistema e responde com o caminho (`null` se cancelou). */
export class PickFolder {
  constructor(
    private readonly deps: {
      picker: FolderPickerPort
      link: Pick<CloudLinkPort, 'send'>
    },
  ) {}

  async execute(command: FolderPickCommand): Promise<void> {
    const { requestId } = command.payload
    try {
      const path = await this.deps.picker.pick()
      this.deps.link.send(replyOk(requestId, { path }))
    } catch (error) {
      this.deps.link.send(
        replyError(
          requestId,
          error,
          [FolderPickerUnavailableError],
          'picker_failed',
          PICK_FAILED,
        ),
      )
    }
  }
}
