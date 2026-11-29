'use client'

import { type KeyboardEvent, type Ref, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'

import { ArrowUp } from 'lucide-react'

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/components/ui/input-group'

type ChatComposerProps = {
  placeholder: string
  /** Sem empresa ainda ou projeto sem computador. */
  disabled: boolean
  /** O agente está respondendo: o botão vira "Parar" e Enter não envia. */
  running: boolean
  /** Envia o texto aparado; `true` limpa o campo. */
  onSend: (text: string) => Promise<boolean>
  onStop: () => void
  /** O campo, para quem precisa focá-lo (ex.: "Ajustar" no cartão do plano). */
  inputRef?: Ref<HTMLTextAreaElement>
}

/** Limite do texto de uma mensagem na API. */
const MAX_LENGTH = 8000

/**
 * Compositor do chat (Paper: "Rodapé · compositor"): `InputGroup` com o campo
 * em cima e, embaixo, a dica de teclado e o botão — Enviar (primary, seta) ou
 * Parar (escuro, quadrado). Enter envia, Shift+Enter quebra a linha, Esc para.
 * O texto de apoio vem de quem usa (no chat da Capri, muda com o plano).
 */
export function ChatComposer({
  placeholder,
  disabled,
  running,
  onSend,
  onStop,
  inputRef,
}: ChatComposerProps) {
  const t = useTranslations('chat')
  const [text, setText] = useState('')
  // envio em andamento: o ref barra um segundo Enter no mesmo tick (o estado
  // só muda no próximo render); o estado desliga o botão
  const sendingRef = useRef(false)
  const [sending, setSending] = useState(false)

  async function submit() {
    const trimmed = text.trim()
    if (running || sendingRef.current || trimmed === '') return
    sendingRef.current = true
    setSending(true)
    try {
      if (await onSend(trimmed)) setText('')
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape' && running) {
      event.preventDefault()
      onStop()
      return
    }
    if (
      event.key !== 'Enter' ||
      event.shiftKey ||
      event.nativeEvent.isComposing
    ) {
      return
    }
    event.preventDefault()
    void submit()
  }

  return (
    <InputGroup className="h-auto flex-col gap-2.5 rounded-lg bg-surface pt-3 pr-3 pb-2.5 pl-3.5 shadow-[0_1px_2px_#16121C0F,0_4px_12px_#16121C0F] max-md:gap-2 max-md:pt-2.5 max-md:pr-2.5 max-md:pb-2">
      <InputGroupTextarea
        ref={inputRef}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={placeholder}
        disabled={disabled}
        maxLength={MAX_LENGTH}
        rows={1}
        className="max-h-60 min-h-0 w-full p-0 text-md leading-md text-text placeholder:text-text-placeholder disabled:placeholder:text-text-disabled md:text-md"
      />
      <InputGroupAddon align="block-end" className="gap-2 p-0">
        <span className="ml-auto font-mono text-2xs text-text-muted max-md:hidden">
          {disabled ? '' : running ? t('stopHint') : t('sendHint')}
        </span>
        {running ? (
          <InputGroupButton
            size="icon-sm"
            variant="default"
            aria-label={t('stop')}
            onClick={onStop}
            className="rounded-sm bg-text text-surface hover:bg-text/90 max-md:size-11 max-md:rounded-full"
          >
            <span
              aria-hidden="true"
              className="size-2.5 rounded-[2px] bg-surface"
            />
          </InputGroupButton>
        ) : (
          <InputGroupButton
            size="icon-sm"
            variant="default"
            aria-label={t('send')}
            disabled={disabled || sending}
            onClick={() => void submit()}
            className="rounded-sm disabled:bg-fill-2 disabled:text-text-disabled disabled:opacity-100 max-md:size-11 max-md:rounded-full"
          >
            <ArrowUp strokeWidth={1.8} />
          </InputGroupButton>
        )}
      </InputGroupAddon>
    </InputGroup>
  )
}
