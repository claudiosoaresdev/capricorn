import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'

type LoadErrorProps = {
  /** O que não carregou (ex.: "Não deu para carregar os aparelhos."). */
  message: string
  /** Texto do botão (ex.: "Tentar de novo"). */
  retryLabel: string
  onRetry: () => void
}

/**
 * Falha ao carregar os dados de uma tela: o aviso de erro (`FormAlert`) e,
 * abaixo dele, o "Tentar de novo" com contorno.
 */
export function LoadError({ message, retryLabel, onRetry }: LoadErrorProps) {
  return (
    <div className="flex flex-col items-start gap-3">
      <FormAlert>{message}</FormAlert>
      <Button variant="outline" onClick={onRetry}>
        {retryLabel}
      </Button>
    </div>
  )
}
