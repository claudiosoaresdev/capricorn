import { accessSync, constants, statSync } from 'node:fs'
import { posix, win32 } from 'node:path'

/** `true` se o caminho é um arquivo executável. */
export function isExecutableFile(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/**
 * Caminho absoluto do `claude` instalado, procurado no `PATH` como o `spawn('claude')` da tool `claude_code` e
 * do `claude auth status` o acham. Assim o cérebro usa o mesmo binário (mesma versão e mesmo login).
 * `undefined` se não estiver no `PATH`.
 */
export function findClaudeBinary(
  env: NodeJS.ProcessEnv = process.env,
  isFile: (path: string) => boolean = isExecutableFile,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  const path = platform === 'win32' ? win32 : posix
  const name = platform === 'win32' ? 'claude.exe' : 'claude'
  for (const dir of (env.PATH ?? '').split(path.delimiter)) {
    if (!dir) continue
    const candidate = path.join(dir, name)
    if (isFile(candidate)) return candidate
  }
  return undefined
}
