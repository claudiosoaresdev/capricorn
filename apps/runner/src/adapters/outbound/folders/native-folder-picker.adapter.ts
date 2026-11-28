import {
  type FolderPickerPort,
  FolderPickerUnavailableError,
} from '../../../application/ports/outbound/folder-picker.port.js'
import type { ExecFile } from './exec-file.js'

const MAC_SCRIPT =
  'POSIX path of (choose folder with prompt "Escolha a pasta do projeto")'

const WIN_SCRIPT = [
  'Add-Type -AssemblyName System.Windows.Forms;',
  '$d = New-Object System.Windows.Forms.FolderBrowserDialog;',
  '$d.Description = "Escolha a pasta do projeto";',
  'if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $d.SelectedPath }',
].join(' ')

interface ExecError {
  readonly code?: unknown
  readonly message?: unknown
  readonly stderr?: unknown
}

/** Abre o seletor de pastas nativo: osascript (macOS), PowerShell (Windows) ou zenity (Linux). */
export class NativeFolderPicker implements FolderPickerPort {
  constructor(
    private readonly platform: NodeJS.Platform,
    private readonly exec: ExecFile,
  ) {}

  async pick(): Promise<string | null> {
    switch (this.platform) {
      case 'darwin':
        return this.pickMac()
      case 'win32':
        return this.pickWindows()
      case 'linux':
        return this.pickLinux()
      default:
        throw new FolderPickerUnavailableError()
    }
  }

  private async pickMac(): Promise<string | null> {
    try {
      const { stdout } = await this.exec('osascript', ['-e', MAC_SCRIPT])
      return clean(stdout)
    } catch (error) {
      const text = `${String((error as ExecError).message)} ${String((error as ExecError).stderr)}`
      if (text.includes('-128') || text.includes('User canceled')) return null
      throw error
    }
  }

  private async pickWindows(): Promise<string | null> {
    const { stdout } = await this.exec('powershell', [
      '-NoProfile',
      '-STA',
      '-Command',
      WIN_SCRIPT,
    ])
    return clean(stdout)
  }

  private async pickLinux(): Promise<string | null> {
    try {
      const { stdout } = await this.exec('zenity', [
        '--file-selection',
        '--directory',
      ])
      return clean(stdout)
    } catch (error) {
      const code = (error as ExecError).code
      if (code === 'ENOENT') throw new FolderPickerUnavailableError()
      if (code === 1) return null
      throw error
    }
  }
}

/** Tira espaços e a barra final (menos na raiz); vazio vira `null`. */
function clean(stdout: string): string | null {
  const trimmed = stdout.trim()
  if (trimmed === '') return null
  const withoutSlash = trimmed.replace(/[\\/]+$/, '')
  return withoutSlash === '' ? trimmed : withoutSlash
}
