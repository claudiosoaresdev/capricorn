'use client'

import { useFormatter, useNow, useTranslations } from 'next-intl'

import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  sortFn_basic,
  type SortingState,
  tableFeatures,
  type Updater,
  useTable,
} from '@tanstack/react-table'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  LaptopIcon,
  SmartphoneIcon,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { DeviceSession } from '@/lib/api/types'

/** Ordem da lista na URL (`?ordem=`): último uso, do mais novo ou do mais velho. */
export const deviceSortOrders = ['recentes', 'antigos'] as const
export type DeviceSort = (typeof deviceSortOrders)[number]

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic },
})
const helper = createColumnHelper<typeof features, DeviceSession>()
const columns = helper.columns([
  helper.accessor('deviceName', { enableSorting: false }),
  helper.accessor((session) => Date.parse(session.lastUsedAt), {
    id: 'lastUsedAt',
    sortFn: 'basic',
  }),
  helper.display({ id: 'actions' }),
])

/** "Em uso agora" até 2 min sem uso; depois "usado há…". */
const IN_USE_MS = 2 * 60_000
const HOUR_MS = 60 * 60_000
const DAY_MS = 24 * HOUR_MS

/** Unidade do "usado há": minutos, horas e então dias (Paper: "há 12 dias"). */
function relativeUnit(elapsedMs: number) {
  if (elapsedMs < HOUR_MS) return 'minute'
  if (elapsedMs < DAY_MS) return 'hour'
  return 'day'
}

type DevicesTableProps = {
  sessions: DeviceSession[]
  sort: DeviceSort
  onSortChange: (sort: DeviceSort) => void
  onRename: (session: DeviceSession) => void
  onRevoke: (session: DeviceSession) => void
  /** "Sair" na linha do aparelho atual. */
  onSignOut: () => void
}

/**
 * Lista de Aparelhos (Paper AUTH-06): nome + "Este aparelho", tipo e último
 * uso, ações. TanStack Table ordena pelo último uso; a ordem vem da URL.
 */
export function DevicesTable({
  sessions,
  sort,
  onSortChange,
  onRename,
  onRevoke,
  onSignOut,
}: DevicesTableProps) {
  const t = useTranslations('settings.devices')
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })

  const sorting: SortingState = [
    { id: 'lastUsedAt', desc: sort === 'recentes' },
  ]
  const table = useTable({
    features,
    columns,
    data: sessions,
    // a linha segue a sessão, não a posição (chave estável no React)
    getRowId: (session) => session.id,
    state: { sorting },
    enableSortingRemoval: false,
    onSortingChange: (updater: Updater<SortingState>) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      onSortChange(next[0]?.desc === false ? 'antigos' : 'recentes')
    },
  })
  const lastUsed = table.getColumn('lastUsedAt')

  const usage = (session: DeviceSession) => {
    const usedAt = new Date(session.lastUsedAt)
    const elapsed = now.getTime() - usedAt.getTime()
    return session.current || elapsed < IN_USE_MS
      ? t('inUseNow')
      : t('usedAgo', {
          time: format.relativeTime(usedAt, {
            now,
            unit: relativeUnit(elapsed),
          }),
        })
  }

  return (
    <div className="overflow-hidden rounded-md border border-border">
      <Table className="text-left">
        <TableHeader className="bg-fill-1">
          <TableRow className="hover:bg-transparent">
            <TableHead
              scope="col"
              className="px-4 py-2 text-xs font-semibold text-text-muted"
            >
              {t('columns.device')}
            </TableHead>
            <TableHead
              scope="col"
              aria-sort={sort === 'recentes' ? 'descending' : 'ascending'}
              className="hidden px-4 py-2 text-xs font-semibold text-text-muted @xl:table-cell"
            >
              <span className="sr-only">{t('columns.lastUsed')}</span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={t('sortBy')}
                onClick={() => lastUsed?.toggleSorting()}
                className="-mx-2 font-semibold text-text-muted hover:bg-transparent hover:text-text"
              >
                <span aria-hidden="true">{t('columns.lastUsed')}</span>
                {sort === 'recentes' ? (
                  <ArrowDownIcon aria-hidden="true" className="size-3.5" />
                ) : (
                  <ArrowUpIcon aria-hidden="true" className="size-3.5" />
                )}
              </Button>
            </TableHead>
            <TableHead scope="col" className="px-4 py-2 text-right">
              <span className="sr-only">{t('columns.actions')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => {
            const session = row.original
            const Icon =
              session.deviceKind === 'mobile' ? SmartphoneIcon : LaptopIcon
            return (
              <TableRow
                key={row.id}
                className="align-middle hover:bg-transparent"
              >
                <TableCell className="px-4 py-3 whitespace-normal">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-fill-1"
                    >
                      <Icon className="size-4 text-text" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span
                          data-testid="device-name"
                          className="text-base font-semibold break-words text-text"
                        >
                          {session.deviceName}
                        </span>
                        {session.current ? (
                          <Badge className="h-auto rounded-xs bg-live-bg px-1.5 py-0 font-semibold text-live-text">
                            {t('thisDevice')}
                          </Badge>
                        ) : null}
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          aria-label={t('renameLabel', {
                            name: session.deviceName,
                          })}
                          onClick={() => onRename(session)}
                          className="h-auto px-0 font-semibold text-primary-text"
                        >
                          {t('rename')}
                        </Button>
                      </div>
                      <span className="font-mono text-2xs text-text-muted">
                        {t(`kind.${session.deviceKind}`)} · {usage(session)}
                      </span>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden px-4 py-3 text-sm whitespace-nowrap text-text-muted @xl:table-cell">
                  <time dateTime={session.lastUsedAt}>
                    {format.dateTime(new Date(session.lastUsedAt), {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </time>
                </TableCell>
                <TableCell className="px-4 py-3 text-right">
                  {session.current ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={onSignOut}
                      className="font-semibold text-text-muted"
                    >
                      {t('signOut')}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={t('revokeLabel', {
                        name: session.deviceName,
                      })}
                      onClick={() => onRevoke(session)}
                      className="font-semibold"
                    >
                      {t('revoke')}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
