/** Ícone do plano (Paper: três nós ligados, 16 px, traço 1,4). */
export function PlanGlyph({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    >
      <circle cx="4" cy="4" r="1.8" />
      <circle cx="4" cy="12" r="1.8" />
      <circle cx="12" cy="8" r="1.8" />
      <path d="M4 5.8v4.4M5.6 4.8 10.4 7.2M5.6 11.2l4.8-2.4" />
    </svg>
  )
}

/** Ficha (Documentar): folha com a ponta dobrada, 16 px. */
export function DocGlyph({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
    >
      <path d="M4 2.5h5.5L12.5 5.5v8H4Z" strokeLinejoin="round" />
      <path d="M9.5 2.5v3h3M6 8.5h4.5M6 11h3" />
    </svg>
  )
}
