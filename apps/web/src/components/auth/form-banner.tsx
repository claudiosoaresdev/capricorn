import type { ReactNode } from 'react'

import { CircleAlert } from 'lucide-react'

/** Aviso de erro acima dos campos (Paper: fundo danger-bg, texto 13/600). */
export function FormBanner({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-sm bg-danger-bg px-3.5 py-3"
    >
      <CircleAlert
        aria-hidden="true"
        strokeWidth={1.4}
        className="mt-px size-4 shrink-0 text-danger"
      />
      <p className="text-sm font-semibold text-danger-text">{children}</p>
    </div>
  )
}
