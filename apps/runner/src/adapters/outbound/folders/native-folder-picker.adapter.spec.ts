import { describe, expect, it, vi } from 'vitest'

import { FolderPickerUnavailableError } from '../../../application/ports/outbound/folder-picker.port.js'
import { NativeFolderPicker } from './native-folder-picker.adapter.js'

const ok = (stdout: string) => vi.fn().mockResolvedValue({ stdout })
const fail = (error: object) => vi.fn().mockRejectedValue(error)

describe('NativeFolderPicker', () => {
  it('macOS: usa osascript e tira a barra final', async () => {
    const exec = ok('/Users/ana/projeto/\n')
    expect(await new NativeFolderPicker('darwin', exec).pick()).toBe(
      '/Users/ana/projeto',
    )
    expect(exec).toHaveBeenCalledWith('osascript', [
      '-e',
      'POSIX path of (choose folder with prompt "Escolha a pasta do projeto")',
    ])
  })

  it('macOS: cancelar (-128) volta null', async () => {
    const exec = fail({ message: 'execution error: User canceled. (-128)' })
    expect(await new NativeFolderPicker('darwin', exec).pick()).toBeNull()
    const byStderr = fail({ message: 'x', stderr: 'User canceled.' })
    expect(await new NativeFolderPicker('darwin', byStderr).pick()).toBeNull()
  })

  it('macOS: outro erro é repassado', async () => {
    const exec = fail({ message: 'boom' })
    await expect(new NativeFolderPicker('darwin', exec).pick()).rejects.toEqual(
      { message: 'boom' },
    )
  })

  it('mantém a raiz como está', async () => {
    expect(await new NativeFolderPicker('darwin', ok('/\n')).pick()).toBe('/')
  })

  it('Windows: usa PowerShell; saída vazia é cancelar', async () => {
    const exec = ok('C:\\Projetos\\app\\\r\n')
    expect(await new NativeFolderPicker('win32', exec).pick()).toBe(
      'C:\\Projetos\\app',
    )
    expect(exec.mock.calls[0]?.[0]).toBe('powershell')
    expect(exec.mock.calls[0]?.[1].slice(0, 3)).toEqual([
      '-NoProfile',
      '-STA',
      '-Command',
    ])
    expect(exec.mock.calls[0]?.[1][3]).toContain('FolderBrowserDialog')
    expect(await new NativeFolderPicker('win32', ok('\r\n')).pick()).toBeNull()
  })

  it('Linux: zenity; código 1 cancela; ENOENT indisponível', async () => {
    const exec = ok('/home/ana/app/\n')
    expect(await new NativeFolderPicker('linux', exec).pick()).toBe(
      '/home/ana/app',
    )
    expect(exec).toHaveBeenCalledWith('zenity', [
      '--file-selection',
      '--directory',
    ])
    expect(
      await new NativeFolderPicker('linux', fail({ code: 1 })).pick(),
    ).toBeNull()
    const missing = new NativeFolderPicker('linux', fail({ code: 'ENOENT' }))
    await expect(missing.pick()).rejects.toBeInstanceOf(
      FolderPickerUnavailableError,
    )
    await expect(missing.pick()).rejects.toMatchObject({
      code: 'picker_unavailable',
      message: 'Este computador não tem seletor de pastas. Cole o caminho.',
    })
    await expect(
      new NativeFolderPicker('linux', fail({ code: 2 })).pick(),
    ).rejects.toEqual({ code: 2 })
  })

  it('outras plataformas: indisponível', async () => {
    await expect(
      new NativeFolderPicker('freebsd', ok('')).pick(),
    ).rejects.toBeInstanceOf(FolderPickerUnavailableError)
  })
})
