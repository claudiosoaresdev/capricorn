import { describe, expect, it } from 'vitest'

import type { FolderPickCommand } from '@capricorn/agents'

import type { OutboxEventPayload } from '../ports/outbound/cloud-link.port.js'
import { FolderPickerUnavailableError } from '../ports/outbound/folder-picker.port.js'
import { PICK_FAILED, PickFolder } from './pick-folder.use-case.js'

const command: FolderPickCommand = {
  id: 'cmd-1',
  type: 'folder.pick',
  payload: { type: 'folder.pick', requestId: 'req-1' },
}

const run = async (pick: () => Promise<string | null>) => {
  const sent: OutboxEventPayload[] = []
  await new PickFolder({
    picker: { pick },
    link: { send: (event) => sent.push(event) },
  }).execute(command)
  return sent
}

describe('PickFolder', () => {
  it('replies with the chosen path', async () => {
    expect(await run(() => Promise.resolve('/home/ana/app'))).toEqual([
      {
        type: 'runner.reply',
        requestId: 'req-1',
        ok: true,
        data: { path: '/home/ana/app' },
      },
    ])
  })

  it('replies with a null path when the person cancels', async () => {
    expect(await run(() => Promise.resolve(null))).toEqual([
      {
        type: 'runner.reply',
        requestId: 'req-1',
        ok: true,
        data: { path: null },
      },
    ])
  })

  it('replies with the code of a known error', async () => {
    const [reply] = await run(() =>
      Promise.reject(new FolderPickerUnavailableError()),
    )
    expect(reply).toMatchObject({
      requestId: 'req-1',
      ok: false,
      code: 'picker_unavailable',
      message: new FolderPickerUnavailableError().message,
    })
  })

  it('replies picker_failed for an unknown error', async () => {
    expect(await run(() => Promise.reject(new Error('boom')))).toEqual([
      {
        type: 'runner.reply',
        requestId: 'req-1',
        ok: false,
        code: 'picker_failed',
        message: PICK_FAILED,
      },
    ])
  })
})
