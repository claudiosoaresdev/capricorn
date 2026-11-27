'use client'

import { memo, type ReactElement } from 'react'
import ReactMarkdown, {
  type Components,
  defaultUrlTransform,
} from 'react-markdown'

import { cn } from 'cn'
import remarkGfm from 'remark-gfm'

import {
  CodeBlock,
  CodeBlockContent,
  CodeBlockLine,
} from '@/components/ui/code-block'
import { Separator } from '@/components/ui/separator'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useHighlightedCode } from '@/hooks/use-highlighted-code'

/** Só links para a web e e-mail; o resto (javascript:, data:, relativo) cai. */
const SAFE_URL = /^(https?|mailto):/i

export function safeUrl(url: string): string | undefined {
  const value = defaultUrlTransform(url)
  return SAFE_URL.test(value) ? value : undefined
}

/** `caminho/arquivo.ts:12` ou `arquivo.md:3-8` — a citação de um trecho. */
const CITATION = /^[\w@.\-/]*\w\.\w+:\d+(-\d+)?$/

export function isCitation(code: string) {
  return CITATION.test(code)
}

/** Bloco de código (Paper: mono 13/20 em fill-1, raio md), colorido pelo shiki. */
function MarkdownCode({ code, language }: { code: string; language: string }) {
  const lines = useHighlightedCode(code, language)
  return (
    <CodeBlock
      data-language={language || undefined}
      className="rounded-md border-transparent bg-fill-1 dark:bg-fill-1"
    >
      <CodeBlockContent className="text-sm leading-base">
        {lines.map((line, index) => (
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  )
}

const heading =
  'font-display text-lg leading-lg font-semibold text-text max-md:leading-md'

const components: Components = {
  h1: ({ node: _, ...props }) => <h1 className={heading} {...props} />,
  h2: ({ node: _, ...props }) => <h2 className={heading} {...props} />,
  h3: ({ node: _, ...props }) => <h3 className={heading} {...props} />,
  h4: ({ node: _, ...props }) => (
    <h4 className="font-semibold text-text" {...props} />
  ),
  h5: ({ node: _, ...props }) => (
    <h5 className="font-semibold text-text" {...props} />
  ),
  h6: ({ node: _, ...props }) => (
    <h6 className="font-semibold text-text-muted" {...props} />
  ),
  ul: ({ node: _, ...props }) => (
    <ul className="flex list-disc flex-col gap-1 pl-5" {...props} />
  ),
  ol: ({ node: _, ...props }) => (
    <ol
      className="flex list-decimal flex-col gap-1 pl-6 marker:font-mono marker:text-xs marker:text-text-muted"
      {...props}
    />
  ),
  li: ({ node: _, ...props }) => (
    <li className="pl-1 [&>ol]:mt-1 [&>ul]:mt-1" {...props} />
  ),
  strong: ({ node: _, ...props }) => (
    <strong className="font-semibold" {...props} />
  ),
  blockquote: ({ node: _, ...props }) => (
    <blockquote
      className="flex flex-col gap-2 border-l-2 border-divider pl-3 text-text-muted"
      {...props}
    />
  ),
  hr: () => <Separator className="bg-divider" />,
  a: ({ node: _, href, children }) =>
    href ? (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold text-primary-text underline-offset-2 hover:underline"
      >
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  // nada de carregar imagem de fora: fica o texto alternativo
  img: ({ alt }) => (alt ? <span>{alt}</span> : null),
  code: ({ node: _, children }) => {
    const text = String(children)
    return isCitation(text) ? (
      <code className="font-sans font-semibold text-primary-text">{text}</code>
    ) : (
      <code className="font-mono text-sm">{children}</code>
    )
  },
  // o filho do <pre> é sempre o <code> da cerca: dele saem texto e linguagem
  pre: ({ children }) => {
    const { className = '', children: code = '' } = (
      children as ReactElement<{ className?: string; children?: string }>
    ).props
    return (
      <MarkdownCode
        code={String(code)}
        language={className.replace(/^language-/, '')}
      />
    )
  },
  table: ({ node: _, ...props }) => <Table variant="outline" {...props} />,
  thead: ({ node: _, ...props }) => <TableHeader {...props} />,
  tbody: ({ node: _, ...props }) => <TableBody {...props} />,
  tr: ({ node: _, ...props }) => <TableRow {...props} />,
  th: ({ node: _, style, ...props }) => (
    <TableHead style={{ textAlign: style?.textAlign }} {...props} />
  ),
  td: ({ node: _, style, ...props }) => (
    <TableCell style={{ textAlign: style?.textAlign }} {...props} />
  ),
}

type MarkdownProps = {
  children: string
  className?: string
}

/**
 * Markdown da resposta do agente (Paper: "Texto com referências"). Sem HTML
 * cru: tag vinda do modelo aparece como texto. Links só http(s) e mailto, em
 * outra aba. Aguenta texto pela metade durante o stream (cerca sem fechar,
 * lista no meio).
 */
export const Markdown = memo(function Markdown({
  children,
  className,
}: MarkdownProps) {
  return (
    <div
      data-slot="markdown"
      className={cn('flex min-w-0 flex-col gap-3 wrap-break-word', className)}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrl}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  )
})
