'use client'

import {
  type KeyboardEvent,
  type Ref,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useTranslations } from 'next-intl'

import { ArrowUp } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import {
  Command,
  CommandItem,
  CommandList,
  CommandShortcut,
} from '@/components/ui/command'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import type { FeedMentionable } from '@/lib/api/types'

/** O que quem chama pode fazer no campo ("Chamar @{agente}" do aviso sem menção). */
export type FeedComposerHandle = {
  /** Põe "@Nome " no fim do texto e foca o campo. */
  insertMention: (name: string) => void
}

type FeedComposerProps = {
  ref?: Ref<FeedComposerHandle>
  placeholder: string
  /** O chip "Em …": "Tarefa {n} · {título}" ou "Geral do projeto". */
  context: string
  /** A lista do @ (a Capri primeiro). */
  mentionables: FeedMentionable[]
  /** Envia o texto aparado; `true` limpa o campo. */
  onSend: (text: string) => Promise<boolean>
  /** O rascunho com que o campo começa (o da thread, ao voltar a ela). */
  initialText?: string
  /** Cada mudança do texto (quem chama guarda o rascunho da thread). */
  onTextChange?: (text: string) => void
  /** A lista do @ acabou de abrir (quem chama pede os agentes de novo). */
  onMentionOpen?: () => void
}

/** Limite do texto de um post na API. */
const MAX_LENGTH = 4000

/** O `@nome` sendo digitado logo antes do cursor (no começo ou depois de espaço). */
const MENTION_AT_CARET = /(?:^|\s)@([\p{L}\p{N}_-]*)$/u

function mentionQuery(text: string, caret: number) {
  const match = MENTION_AT_CARET.exec(text.slice(0, caret))
  if (!match) return null
  // o grupo sempre casa (vazio logo depois do @)
  const query = match[1] as string
  return { query, start: caret - query.length - 1 }
}

/**
 * Compositor do feed (Paper "Rodapé · compositor" do feed): o campo, o chip
 * "Em {thread}", "⏎ enviar" e o botão. Digitar "@" abre "AGENTES DESTE
 * PROJETO" (Paper RDO e "Lista do @ vazia") num `Popover` com `Command`, com o
 * foco sempre no campo: a lista filtra pelo começo do nome; setas, Enter/Tab
 * e clique escolhem, Esc fecha. Só com a Capri, a lista explica que os
 * agentes aparecem quando ganham tarefa.
 */
export function FeedComposer({
  ref,
  placeholder,
  context,
  mentionables,
  onSend,
  initialText = '',
  onTextChange,
  onMentionOpen,
}: FeedComposerProps) {
  const t = useTranslations('feed.composer')
  const listId = useId()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState(initialText)
  const [caret, setCaret] = useState(initialText.length)
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  // envio em andamento: o ref barra um segundo Enter no mesmo tick
  const sendingRef = useRef(false)
  const [sending, setSending] = useState(false)

  const mention = dismissed ? null : mentionQuery(text, caret)
  const matches = mention
    ? mentionables.filter((agent) =>
        agent.name.toLowerCase().startsWith(mention.query.toLowerCase()),
      )
    : []
  const open = matches.length > 0
  const onlyCapri = mentionables.length <= 1
  const highlighted = Math.min(active, matches.length - 1)

  // o item ativo do cmdk tem id próprio: o campo aponta para ele
  useLayoutEffect(() => {
    const input = inputRef.current as HTMLTextAreaElement
    const option = open
      ? document.getElementById(listId)?.querySelectorAll('[cmdk-item]')[
          highlighted
        ]
      : undefined
    if (option) input.setAttribute('aria-activedescendant', option.id)
    else input.removeAttribute('aria-activedescendant')
  })

  function update(value: string, position: number) {
    if (!mentionQuery(text, caret) && mentionQuery(value, position)) {
      onMentionOpen?.()
    }
    setText(value)
    setCaret(position)
    setActive(0)
    setDismissed(false)
    onTextChange?.(value)
  }

  function pick(agent: FeedMentionable) {
    // `open` garante a menção em curso
    const { start } = mention as { start: number }
    const before = `${text.slice(0, start)}@${agent.name} `
    update(before + text.slice(caret), before.length)
    // a lista só abre com o campo na tela
    const input = inputRef.current as HTMLTextAreaElement
    input.focus()
    requestAnimationFrame(() =>
      input.setSelectionRange(before.length, before.length),
    )
  }

  useImperativeHandle(ref, () => ({
    insertMention(name) {
      const gap = text === '' || /\s$/.test(text) ? '' : ' '
      const next = `${text}${gap}@${name} `
      update(next, next.length)
      const input = inputRef.current as HTMLTextAreaElement
      input.focus()
      requestAnimationFrame(() =>
        input.setSelectionRange(next.length, next.length),
      )
    },
  }))

  async function submit() {
    const trimmed = text.trim()
    if (sendingRef.current || trimmed === '') return
    sendingRef.current = true
    setSending(true)
    try {
      if (await onSend(trimmed)) update('', 0)
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // compondo (IME): as teclas são do teclado do sistema
    if (event.nativeEvent.isComposing) return
    if (open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        setActive((highlighted + step + matches.length) % matches.length)
        return
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault()
        pick(matches[highlighted] as FeedMentionable)
        return
      }
      if (event.key === 'Escape') {
        event.preventDefault()
        setDismissed(true)
        return
      }
    }
    if (event.key !== 'Enter' || event.shiftKey) return
    event.preventDefault()
    void submit()
  }

  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <InputGroup className="h-auto flex-col gap-2.5 rounded-lg bg-surface pt-3 pr-3 pb-2.5 pl-3.5 shadow-[0_1px_2px_#16121C0F,0_4px_12px_#16121C0F] max-md:gap-2 max-md:pt-2.5 max-md:pr-2.5 max-md:pb-2">
          <InputGroupTextarea
            ref={inputRef}
            value={text}
            onChange={(event) =>
              update(event.target.value, event.target.selectionStart)
            }
            // o cursor andou (clique ou setas ←/→): a lista segue o @ dele
            onClick={(event) => setCaret(event.currentTarget.selectionStart)}
            onKeyUp={(event) => setCaret(event.currentTarget.selectionStart)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            aria-label={placeholder}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            maxLength={MAX_LENGTH}
            rows={1}
            className="max-h-60 min-h-0 w-full p-0 text-md leading-md text-text placeholder:text-text-placeholder md:text-md"
          />
          <InputGroupAddon align="block-end" className="gap-2 p-0">
            <span className="flex h-7 items-center gap-1.5 rounded-sm bg-fill-1 px-2 text-xs leading-xs">
              <span className="text-text-muted">{t('in')}</span>
              <span className="font-semibold text-text">{context}</span>
            </span>
            <span className="ml-auto font-mono text-2xs text-text-muted max-md:hidden">
              {t('sendHint')}
            </span>
            <InputGroupButton
              size="icon-sm"
              variant="default"
              aria-label={t('send')}
              disabled={sending}
              onClick={() => void submit()}
              className="rounded-sm disabled:bg-fill-2 disabled:text-text-disabled disabled:opacity-100 max-md:size-11 max-md:rounded-full"
            >
              <ArrowUp strokeWidth={1.8} />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        alignOffset={12}
        // o foco fica no campo: a lista só acompanha o que se digita
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        className="w-[360px] max-w-[calc(100vw-2rem)] gap-0 rounded-md border border-border bg-surface p-1.5 shadow-[0_8px_24px_#16121C1F] ring-0"
      >
        <Command
          id={listId}
          shouldFilter={false}
          value={matches[highlighted]?.agentId ?? ''}
          onValueChange={(value) =>
            setActive(matches.findIndex((agent) => agent.agentId === value))
          }
          className="rounded-none! bg-transparent p-0"
        >
          <p
            aria-hidden="true"
            className="px-2 py-1.5 text-xs leading-xs font-semibold tracking-caps text-text-muted"
          >
            {t('mentionsEyebrow')}
          </p>
          <CommandList label={t('mentionsLabel')} className="max-h-60">
            {matches.map((agent) => (
              <CommandItem
                key={agent.agentId}
                value={agent.agentId}
                onSelect={() => pick(agent)}
                // o campo não perde o foco
                onMouseDown={(event) => event.preventDefault()}
                className="cursor-pointer gap-2 rounded-sm p-2 data-selected:bg-tint-selected"
              >
                <AgentFace
                  agentId={agent.agentId}
                  name=""
                  className="size-6 shrink-0"
                />
                <span className="font-display text-sm leading-sm font-semibold text-text">
                  {agent.name}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs leading-xs text-text-muted">
                  {agent.squadName
                    ? t('agentLine', {
                        squad: agent.squadName,
                        status: t(`agentStatus.${agent.status}`),
                      })
                    : t('capriSquad')}
                </span>
                <CommandShortcut
                  aria-hidden="true"
                  className="font-mono text-2xs leading-2xs tracking-normal text-text-muted"
                >
                  ⏎
                </CommandShortcut>
              </CommandItem>
            ))}
          </CommandList>
          {onlyCapri ? (
            <div className="mt-1 flex flex-col gap-0.5 border-t border-divider px-2 pt-2.5 pb-1">
              <p className="text-sm leading-sm font-semibold text-text">
                {t('noAgentsTitle')}
              </p>
              <p className="text-xs leading-xs text-text-muted">
                {t('noAgentsDescription')}
              </p>
            </div>
          ) : (
            <p className="px-2 pt-2 pb-1 text-xs leading-xs text-text-muted">
              {t('mentionsHint')}
            </p>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  )
}
