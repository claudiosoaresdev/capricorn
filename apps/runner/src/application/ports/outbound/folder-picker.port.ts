/** Abre o seletor de pastas do sistema operacional. */
export interface FolderPickerPort {
  /** Caminho escolhido (sem barra final) ou `null` se a pessoa cancelou. */
  pick(): Promise<string | null>
}

/** Este computador não tem seletor de pastas (ex.: Linux sem `zenity`). */
export class FolderPickerUnavailableError extends Error {
  override readonly name = 'FolderPickerUnavailableError'
  readonly code = 'picker_unavailable'

  constructor() {
    super('Este computador não tem seletor de pastas. Cole o caminho.')
  }
}
