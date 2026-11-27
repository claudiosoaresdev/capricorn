import type { ReactNode } from 'react'

import { cn } from 'cn'

/** Rótulo mono 11px, caixa alta e espaçado (Paper "MODELOS", "PERSONALIDADE"…). */
export function Eyebrow({
  children,
  className,
  id,
}: {
  children: ReactNode
  className?: string
  id?: string
}) {
  return (
    <p
      id={id}
      className={cn(
        'font-mono text-2xs font-medium tracking-[0.14em] text-text-muted uppercase',
        className,
      )}
    >
      {children}
    </p>
  )
}

/**
 * Painel lateral da ficha (Paper "Painel · Memória", 440px): topo de 56px
 * com o rótulo e um valor à direita, o conteúdo e as ações embaixo.
 */
export function SidePanel({
  label,
  aside,
  children,
  actions,
}: {
  label: string
  aside?: ReactNode
  children: ReactNode
  actions?: ReactNode
}) {
  return (
    <aside
      aria-label={label}
      className="flex shrink-0 flex-col border-divider bg-surface max-lg:border-t lg:w-panel lg:border-l lg:border-l-border"
    >
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-divider px-5">
        <Eyebrow className="flex-1">{label}</Eyebrow>
        {aside ? (
          <span className="font-mono text-2xs text-text-muted">{aside}</span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-5 p-5">{children}</div>
      {actions ? (
        <div className="flex shrink-0 items-center gap-2 border-t border-divider px-5 py-4">
          {actions}
        </div>
      ) : null}
    </aside>
  )
}
