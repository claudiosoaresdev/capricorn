export type Sector =
  'technology' | 'marketing' | 'finance' | 'hr' | 'product' | 'board'

export const SECTOR_LABELS: Record<Sector, string> = {
  technology: 'Tecnologia',
  marketing: 'Marketing',
  finance: 'Financeiro',
  hr: 'RH',
  product: 'Produto',
  board: 'Diretoria',
}

/** Setores em que dá para contratar (a Diretoria é só da Capri). */
export const HIRING_SECTORS: readonly Sector[] = [
  'technology',
  'marketing',
  'finance',
  'hr',
  'product',
]
