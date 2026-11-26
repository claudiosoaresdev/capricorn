'use client'

import * as React from 'react'

import { cn } from 'cn'

type TableVariant = 'default' | 'outline'

/**
 * Variante da tabela para as partes (cabeçalho, linhas, células): elas
 * aplicam o visual da variante antes do `className`, que ainda pode ajustar.
 */
const TableVariantContext = React.createContext<TableVariant>('default')

/**
 * `outline`: tabela emoldurada do Paper (borda arredondada no contêiner,
 * cabeçalho fill-1 com títulos 12/600 text-muted, células px-4 py-3, linhas
 * sem o realce do mouse).
 */
function Table({
  className,
  variant = 'default',
  ...props
}: React.ComponentProps<'table'> & { variant?: TableVariant }) {
  return (
    <TableVariantContext.Provider value={variant}>
      <div
        data-slot="table-container"
        data-variant={variant}
        className={cn(
          'relative w-full overflow-x-auto',
          variant === 'outline' && 'rounded-md border border-border',
        )}
      >
        <table
          data-slot="table"
          className={cn('w-full caption-bottom text-sm', className)}
          {...props}
        />
      </div>
    </TableVariantContext.Provider>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  const variant = React.useContext(TableVariantContext)
  return (
    <thead
      data-slot="table-header"
      className={cn(
        '[&_tr]:border-b',
        variant === 'outline' && 'bg-fill-1',
        className,
      )}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return (
    <tbody
      data-slot="table-body"
      className={cn('[&_tr:last-child]:border-0', className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        'border-t bg-muted/50 font-medium [&>tr]:last:border-b-0',
        className,
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  const variant = React.useContext(TableVariantContext)
  return (
    <tr
      data-slot="table-row"
      className={cn(
        'border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted',
        variant === 'outline' && 'hover:bg-transparent',
        className,
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  const variant = React.useContext(TableVariantContext)
  return (
    <th
      data-slot="table-head"
      className={cn(
        'h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0',
        variant === 'outline' &&
          'px-4 py-2 text-xs font-semibold text-text-muted',
        className,
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
  const variant = React.useContext(TableVariantContext)
  return (
    <td
      data-slot="table-cell"
      className={cn(
        'p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0',
        variant === 'outline' && 'px-4 py-3',
        className,
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<'caption'>) {
  return (
    <caption
      data-slot="table-caption"
      className={cn('mt-4 text-sm text-muted-foreground', className)}
      {...props}
    />
  )
}

export {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
}
