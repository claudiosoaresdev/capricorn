import { access, readdir, readFile, stat } from 'node:fs/promises'

import type { FolderFs } from './fs-folder-inspector.adapter.js'

/** `FolderFs` de verdade, sobre o `node:fs/promises`. */
export const nodeFolderFs: FolderFs = {
  stat: (path) => stat(path),
  readFile: (path) => readFile(path, 'utf8'),
  readdir: (path) => readdir(path),
  exists: (path) =>
    access(path).then(
      () => true,
      () => false,
    ),
}
