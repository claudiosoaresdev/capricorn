import { cn } from 'cn'

import { toolLabel } from '@/lib/chat/agent-reply'

type AgentActivityProps = {
  /** Quem faz (sem nome, a linha começa pelo que ele faz). */
  name?: string
  state: 'working' | 'queued'
  /** A última ferramenta ("Rodando npm run build"); só vale trabalhando. */
  summary: string | null
  /** O texto sem ferramenta: "trabalhando" ou o da fila. */
  fallback: string
  className?: string
}

/**
 * Ponto da atividade (Paper, 6 px): vivo com o anel `live-bg` trabalhando;
 * anel `info` vazado na fila.
 */
export function ActivityDot({ state }: { state: 'working' | 'queued' }) {
  return (
    <span
      aria-hidden="true"
      data-state={state}
      className={cn(
        'size-1.5 shrink-0 rounded-full',
        state === 'working'
          ? 'bg-live shadow-[0_0_0_3px_var(--color-live-bg)]'
          : 'border-[1.5px] border-info',
      )}
    />
  )
}

/** "Rodando npm run build": o verbo no texto, o alvo em mono. */
export function ToolSummary({ summary }: { summary: string }) {
  const { verb, target } = toolLabel(summary)
  return (
    <span>
      {verb}
      {target ? (
        <>
          {' '}
          <span className="font-mono text-2xs text-text">{target}</span>
        </>
      ) : null}
    </span>
  )
}

/**
 * Uma linha "o que o agente faz agora" (Paper "Rodando · O que cada agente
 * faz"): o ponto, o nome (600) e a ferramenta, ou o texto da fila. Texto xs
 * muted, gap 6.
 */
export function AgentActivity({
  name,
  state,
  summary,
  fallback,
  className,
}: AgentActivityProps) {
  return (
    <span
      className={cn(
        'flex min-w-0 items-center gap-1.5 text-xs leading-xs text-text-muted',
        className,
      )}
    >
      <ActivityDot state={state} />
      <span className="min-w-0">
        {name ? (
          <>
            <span className="font-semibold text-text">{name}</span>
            {' · '}
          </>
        ) : null}
        {state === 'working' && summary ? (
          <ToolSummary summary={summary} />
        ) : (
          fallback
        )}
      </span>
    </span>
  )
}

/** Os três pontos de "está respondendo" (Paper: 5 px, 100/60/30%, pulsando). */
export function TypingDots() {
  return (
    <span
      aria-hidden="true"
      className="flex items-center gap-[3px] rounded-full bg-fill-2 px-2 py-1.5"
    >
      {[0, 200, 400].map((delay) => (
        <span
          key={delay}
          style={{ animationDelay: `${delay}ms` }}
          className="size-[5px] animate-pulse rounded-full bg-text-muted motion-reduce:animate-none"
        />
      ))}
    </span>
  )
}
