import { cn } from 'cn'

export type DetectionStatus = 'found' | 'reading' | 'missing' | 'warn' | 'error'

/**
 * Ícone de status da linha de detecção (Paper "Linha de detecção · status",
 * mesma linguagem do nó do plano): Encontrado (✓ live), Lendo… (arco live
 * girando), Faltando (círculo tracejado info), Atenção (! warn) e Não deu
 * para ler (× danger). Decorativo: o texto da linha diz o status.
 */
export function StatusIcon({
  status,
  className,
}: {
  status: DetectionStatus
  className?: string
}) {
  return (
    <svg
      aria-hidden="true"
      data-slot="detection-status"
      data-status={status}
      viewBox="0 0 18 18"
      className={cn(
        'size-[18px] shrink-0',
        status === 'reading' && 'animate-spin',
        className,
      )}
    >
      {status === 'found' ? (
        <>
          <circle cx="9" cy="9" r="9" fill="var(--color-live-bg)" />
          <path
            d="M5.2 9.3 7.6 11.7 12.8 6.5"
            fill="none"
            stroke="var(--color-live-text)"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : null}
      {status === 'reading' ? (
        <>
          <circle
            cx="9"
            cy="9"
            r="7"
            fill="none"
            stroke="var(--color-fill-2)"
            strokeWidth="2.4"
          />
          <path
            d="M9 2a7 7 0 0 1 7 7"
            fill="none"
            stroke="var(--color-live)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </>
      ) : null}
      {status === 'missing' ? (
        <circle
          cx="9"
          cy="9"
          r="8"
          fill="none"
          stroke="var(--color-info)"
          strokeWidth="1.6"
          strokeDasharray="2.6 2.2"
        />
      ) : null}
      {status === 'warn' ? (
        <>
          <circle cx="9" cy="9" r="9" fill="var(--color-warn-bg)" />
          <path
            d="M9 5v5"
            stroke="var(--color-warn-text)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="9" cy="13" r="1" fill="var(--color-warn-text)" />
        </>
      ) : null}
      {status === 'error' ? (
        <>
          <circle cx="9" cy="9" r="9" fill="var(--color-danger-bg)" />
          <path
            d="m6.2 6.2 5.6 5.6m0-5.6-5.6 5.6"
            stroke="var(--color-danger-text)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      ) : null}
    </svg>
  )
}
