'use client'

import { useTranslations } from 'next-intl'

import {
  columnFilteringFeature,
  type ColumnFiltersState,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_equalsString,
  filterFn_includesString,
  globalFilteringFeature,
  rowSortingFeature,
  sortFn_basic,
  sortFn_text,
  type SortingState,
  tableFeatures,
  useTable,
} from '@tanstack/react-table'
import { LockIcon } from 'lucide-react'

import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Empty, EmptyDescription } from '@/components/ui/empty'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import type { CompanyRole, Member } from '@/lib/api/types'
import { initialsOf } from '@/lib/initials'

/** Ordem da lista na URL (`?ordem=`). */
export const peopleSortOrders = ['nome', 'papel'] as const
export type PeopleSort = (typeof peopleSortOrders)[number]

export const companyRoles = ['owner', 'admin', 'member'] as const

/**
 * Avatar 36 centrado na linha mesmo com a descrição (o `ItemMedia` sobe para
 * o topo quando há `ItemDescription`).
 */
const IDENTITY_MEDIA =
  'group-has-data-[slot=item-description]/item:translate-y-0 group-has-data-[slot=item-description]/item:self-center'

const ROLE_ORDER: Record<CompanyRole, number> = {
  owner: 0,
  admin: 1,
  member: 2,
}

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: {
    includesString: filterFn_includesString,
    equalsString: filterFn_equalsString,
  },
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { text: sortFn_text, basic: sortFn_basic },
})
const helper = createColumnHelper<typeof features, Member>()
const columns = helper.columns([
  helper.accessor('name', { sortFn: 'text' }),
  helper.accessor('email', { enableSorting: false }),
  helper.accessor('role', {
    filterFn: 'equalsString',
    enableGlobalFilter: false,
    enableSorting: false,
  }),
  helper.accessor((member) => ROLE_ORDER[member.role], {
    id: 'roleOrder',
    sortFn: 'basic',
    enableGlobalFilter: false,
  }),
])

type PeopleTableProps = {
  members: Member[]
  /** Busca por nome ou e-mail. */
  search: string
  roleFilter: CompanyRole | null
  sort: PeopleSort
  /** Papéis que dá para escolher para a pessoa (vazio = sem seletor). */
  rolesFor: (member: Member) => CompanyRole[]
  canRemove: (member: Member) => boolean
  /** Explica por que o papel está travado (ex.: Admin diante de um Dono). */
  lockedHint: (member: Member) => string | null
  onRoleChange: (member: Member, role: CompanyRole) => void
  onRemove: (member: Member) => void
  /** Vínculo com uma troca de papel em andamento. */
  pendingId: string | null
}

/**
 * Pessoas (Paper AUTH-10): avatar, nome · você, e-mail · projetos, papel e
 * "Remover". TanStack Table filtra (busca + papel) e ordena (nome ou papel).
 */
export function PeopleTable({
  members,
  search,
  roleFilter,
  sort,
  rolesFor,
  canRemove,
  lockedHint,
  onRoleChange,
  onRemove,
  pendingId,
}: PeopleTableProps) {
  const t = useTranslations('company')

  const sorting: SortingState =
    sort === 'papel'
      ? [
          { id: 'roleOrder', desc: false },
          { id: 'name', desc: false },
        ]
      : [{ id: 'name', desc: false }]
  const columnFilters: ColumnFiltersState = roleFilter
    ? [{ id: 'role', value: roleFilter }]
    : []
  const table = useTable({
    features,
    columns,
    data: members,
    // a linha segue o vínculo, não a posição (chave estável no React)
    getRowId: (member) => member.membershipId,
    state: { sorting, columnFilters, globalFilter: search.trim() },
    globalFilterFn: 'includesString',
  })
  const rows = table.getRowModel().rows

  const projectsOf = (member: Member) =>
    member.role !== 'member'
      ? t('people.allProjects')
      : member.projectIds.length > 0
        ? t('people.projects', { count: member.projectIds.length })
        : t('people.noProjects')

  if (rows.length === 0) {
    return (
      <Empty variant="inline">
        <EmptyDescription>{t('people.empty')}</EmptyDescription>
      </Empty>
    )
  }

  return (
    <Table variant="outline" className="text-left">
      <TableHeader>
        <TableRow>
          <TableHead scope="col">{t('people.columns.person')}</TableHead>
          <TableHead scope="col" className="text-right">
            {t('people.columns.role')}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const member = row.original
          const options = rolesFor(member)
          const hint = lockedHint(member)
          return (
            <TableRow key={row.id}>
              <TableCell className="whitespace-normal">
                <Item size="sm" className="flex-nowrap gap-3">
                  <ItemMedia className={IDENTITY_MEDIA}>
                    <Avatar
                      variant="initials"
                      aria-hidden="true"
                      className="size-9"
                    >
                      <AvatarFallback>{initialsOf(member.name)}</AvatarFallback>
                    </Avatar>
                  </ItemMedia>
                  <ItemContent className="min-w-0 gap-0.5">
                    <ItemTitle className="line-clamp-none block text-base font-semibold break-words text-text">
                      <span data-testid="member-name">{member.name}</span>
                      {member.isYou ? (
                        <span className="font-normal text-text-muted">
                          {' · '}
                          <span>{t('people.you')}</span>
                        </span>
                      ) : null}
                    </ItemTitle>
                    <ItemDescription className="line-clamp-none text-sm text-text-muted">
                      <span className="break-all">{member.email}</span>
                      {' · '}
                      {projectsOf(member)}
                    </ItemDescription>
                  </ItemContent>
                </Item>
              </TableCell>
              <TableCell className="text-right align-middle">
                <div className="flex flex-col items-end gap-1.5 @xl:flex-row @xl:items-center @xl:justify-end @xl:gap-2">
                  {options.length > 1 ? (
                    <NativeSelect
                      aria-label={t('people.roleLabel', {
                        name: member.name,
                      })}
                      value={member.role}
                      disabled={pendingId === member.membershipId}
                      onChange={(event) =>
                        onRoleChange(member, event.target.value as CompanyRole)
                      }
                      className="w-28"
                    >
                      {options.map((role) => (
                        <NativeSelectOption key={role} value={role}>
                          {t(`roles.${role}`)}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-text">
                      {t(`roles.${member.role}`)}
                      {hint ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            {/* focável: o motivo também aparece pelo teclado */}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-2xs"
                              aria-label={hint}
                              className="text-text-muted hover:bg-transparent hover:text-text-muted focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-focus dark:hover:bg-transparent"
                            >
                              <LockIcon aria-hidden="true" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>{hint}</TooltipContent>
                        </Tooltip>
                      ) : null}
                    </span>
                  )}
                  {canRemove(member) ? (
                    <Button
                      variant="destructive-ghost"
                      size="sm"
                      aria-label={t('people.removeLabel', {
                        name: member.name,
                      })}
                      onClick={() => onRemove(member)}
                    >
                      {t('people.remove')}
                    </Button>
                  ) : null}
                </div>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
