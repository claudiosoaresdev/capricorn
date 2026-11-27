'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { CheckIcon, CircleCheckIcon, CrownIcon, PlusIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Item, ItemContent, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Link } from '@/i18n/navigation'
import {
  type HireRole,
  HIRING_SECTORS,
  type HiringSector,
} from '@/lib/api/types'

import { CreateRoleSheet } from './create-role-sheet'
import {
  chip,
  Eyebrow,
  HireFrame,
  panelButton,
  StepHeading,
} from './hire-frame'

/**
 * Passo 1 · Função (Paper "Escolher função" e "Criar função"): abas por setor
 * com a contagem, cartões do catálogo e da empresa e o "Criar função", que
 * abre o painel lateral. À direita, o que a função escolhida entrega.
 */
export function RoleStep({
  companyId,
  roles,
  selected,
  onSelect,
  onContinue,
}: {
  companyId: string
  roles: HireRole[]
  selected: HireRole | null
  onSelect: (role: HireRole) => void
  onContinue: (role: HireRole) => void
}) {
  const t = useTranslations('hire')
  const [sector, setSector] = useState<HiringSector>(() =>
    selected ? (selected.sector as HiringSector) : HIRING_SECTORS[0],
  )
  const [creating, setCreating] = useState(false)
  const bySector = (value: HiringSector) =>
    roles.filter((role) => role.sector === value)
  // o id vem de um cartão desta mesma lista
  const select = (id: string) =>
    onSelect(roles.find((candidate) => candidate.id === id) as HireRole)

  return (
    <HireFrame
      step={0}
      panel={{
        eyebrow: t('rolePanel.eyebrow'),
        children: selected ? (
          <RolePanel role={selected} />
        ) : (
          <p className="text-sm text-text-muted">{t('rolePanel.none')}</p>
        ),
        actions: (
          <>
            <Button
              className={panelButton}
              disabled={!selected}
              onClick={selected ? () => onContinue(selected) : undefined}
            >
              {t('rolePanel.continue')}
            </Button>
            <Button variant="outline" className={panelButton} asChild>
              <Link href="/">{t('rolePanel.cancel')}</Link>
            </Button>
          </>
        ),
      }}
    >
      <StepHeading
        title={t('role.title')}
        description={t('role.description')}
      />
      <Tabs
        value={sector}
        onValueChange={(value) => setSector(value as HiringSector)}
        className="gap-6"
      >
        <TabsList
          variant="line"
          aria-label={t('role.sectorsLabel')}
          className="h-auto! w-full justify-start gap-5 overflow-x-auto border-b border-divider p-0"
        >
          {HIRING_SECTORS.map((value) => (
            <TabsTrigger
              key={value}
              value={value}
              className="group/tab h-auto flex-none gap-1.5 rounded-none border-0 border-b-2 border-transparent px-0 pt-0 pb-2 text-base font-medium text-text-muted after:hidden hover:text-text data-active:border-primary data-active:font-semibold data-active:text-text"
            >
              {t(`sectors.${value}`)}
              <span className="font-mono text-2xs font-normal text-text-muted group-data-[state=active]/tab:text-primary-text">
                {bySector(value).length}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
        {HIRING_SECTORS.map((value) => {
          const catalog = bySector(value).filter((r) => r.origin === 'catalog')
          const own = bySector(value).filter((r) => r.origin === 'company')
          return (
            <TabsContent
              key={value}
              value={value}
              className="flex flex-col gap-6"
            >
              {catalog.length > 0 ? (
                <section className="flex flex-col gap-3">
                  <Eyebrow>{t('role.catalog')}</Eyebrow>
                  <RoleCards
                    roles={catalog}
                    selectedId={selected?.id}
                    onSelect={select}
                  />
                </section>
              ) : (
                <p className="text-sm text-text-muted">{t('role.empty')}</p>
              )}
              <section className="flex flex-col gap-3">
                <Eyebrow>{t('role.company')}</Eyebrow>
                <RoleCards
                  roles={own}
                  selectedId={selected?.id}
                  onSelect={select}
                  trailing={
                    <Button
                      variant="outline"
                      onClick={() => setCreating(true)}
                      aria-pressed={creating}
                      className="h-auto min-h-[74px] gap-2.5 rounded-md border-[1.5px] border-dashed border-border-hover bg-transparent p-3.5 text-sm font-semibold text-text hover:bg-tint-hover aria-pressed:border-solid aria-pressed:border-primary aria-pressed:bg-tint-selected"
                    >
                      <PlusIcon aria-hidden="true" className="size-3.5" />
                      {t('role.createRole')}
                    </Button>
                  }
                />
              </section>
            </TabsContent>
          )
        })}
      </Tabs>
      <CreateRoleSheet
        companyId={companyId}
        open={creating}
        defaultSector={sector}
        onOpenChange={setCreating}
        onCreated={(role) => {
          setSector(role.sector as HiringSector)
          onSelect(role)
        }}
      />
    </HireFrame>
  )
}

/** Cartões de função selecionáveis (um por vez), em grade de 2 colunas. */
function RoleCards({
  roles,
  selectedId,
  onSelect,
  trailing,
}: {
  roles: HireRole[]
  selectedId: string | undefined
  onSelect: (id: string) => void
  trailing?: React.ReactNode
}) {
  const t = useTranslations('hire.role')
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {roles.length > 0 ? (
        <ToggleGroup
          type="single"
          value={selectedId ?? ''}
          onValueChange={(value) => {
            if (value) onSelect(value)
          }}
          className="contents"
        >
          {roles.map((role) => {
            const isSelected = role.id === selectedId
            const counts = [
              role.starterSkills.length > 0
                ? t('skills', { count: role.starterSkills.length })
                : null,
              role.tools.length > 0
                ? t('tools', { count: role.tools.length })
                : null,
            ].filter(Boolean)
            return (
              <ToggleGroupItem
                key={role.id}
                value={role.id}
                className="h-auto w-full flex-col items-stretch justify-start gap-2 rounded-md border border-border bg-transparent p-3.5 text-left whitespace-normal hover:bg-tint-hover data-[state=on]:border-[1.5px] data-[state=on]:border-primary data-[state=on]:bg-tint-selected"
              >
                <span className="flex items-center gap-2">
                  <span className="grow text-md leading-5 font-semibold text-text">
                    {role.title}
                  </span>
                  {role.origin === 'company' ? (
                    <Badge
                      shape="tag"
                      className="h-5 bg-info-bg px-1.5 text-2xs font-semibold text-info"
                    >
                      {t('fromCompany')}
                    </Badge>
                  ) : null}
                  {isSelected ? (
                    <CircleCheckIcon
                      aria-hidden="true"
                      className="size-4 fill-primary text-on-primary"
                    />
                  ) : null}
                </span>
                <span className="text-sm font-medium text-text-muted">
                  {role.summary}
                </span>
                {role.canLeadSquad || counts.length > 0 ? (
                  <span className="flex items-center gap-1.5">
                    {role.canLeadSquad ? (
                      <Badge
                        shape="tag"
                        className={
                          isSelected
                            ? 'h-[22px] bg-surface px-[7px] text-2xs font-semibold text-text'
                            : 'h-[22px] bg-fill-1 px-[7px] text-2xs font-semibold text-text'
                        }
                      >
                        {t('canLead')}
                      </Badge>
                    ) : null}
                    <span className="font-mono text-2xs font-normal text-text-muted">
                      {counts.join(' · ')}
                    </span>
                  </span>
                ) : null}
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
      ) : null}
      {trailing}
    </div>
  )
}

/** O que a função escolhida entrega, usa e se pode liderar. */
function RolePanel({ role }: { role: HireRole }) {
  const t = useTranslations('hire')
  const sector = t(`sectors.${role.sector}`)
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold text-text-muted">
          {role.origin === 'catalog'
            ? t('rolePanel.catalog', { sector })
            : t('rolePanel.company', { sector })}
        </p>
        <h2 className="font-display text-xl font-bold text-text">
          {role.title}
        </h2>
        <p className="text-base font-medium text-text-muted">{role.summary}</p>
      </div>
      <section className="flex flex-col gap-2">
        <Eyebrow>{t('rolePanel.delivers')}</Eyebrow>
        <ul className="flex flex-col gap-2">
          {role.responsibilities.map((item) => (
            <li
              key={item}
              className="flex items-center gap-2 text-sm font-medium text-text"
            >
              <CheckIcon
                aria-hidden="true"
                className="size-3.5 shrink-0 text-live-text"
                strokeWidth={2.4}
              />
              {item}
            </li>
          ))}
        </ul>
      </section>
      {role.tools.length > 0 ? (
        <section className="flex flex-col gap-2">
          <Eyebrow>{t('rolePanel.tools')}</Eyebrow>
          <ul className="flex flex-wrap gap-1.5">
            {role.tools.map((tool) => (
              <li key={tool}>
                <Badge
                  variant="muted"
                  shape="tag"
                  className={`${chip} bg-fill-1`}
                >
                  {tool}
                </Badge>
              </li>
            ))}
          </ul>
          <p className="text-xs font-medium text-text-muted">
            {t('rolePanel.toolsHint')}
          </p>
        </section>
      ) : null}
      {role.starterSkills.length > 0 ? (
        <section className="flex flex-col gap-2">
          <Eyebrow>{t('rolePanel.skills')}</Eyebrow>
          <ul className="flex flex-wrap gap-1.5">
            {role.starterSkills.map((skill) => (
              <li key={skill}>
                <Badge variant="outline" shape="tag" className={chip}>
                  {skill}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {role.canLeadSquad ? (
        <Item
          variant="muted"
          className="flex-nowrap gap-2.5 rounded-md bg-fill-1 px-3.5 py-3"
        >
          <ItemMedia>
            <CrownIcon aria-hidden="true" className="size-4 text-text" />
          </ItemMedia>
          <ItemContent>
            <ItemTitle className="line-clamp-none text-sm font-medium text-text">
              {t('rolePanel.lead')}
            </ItemTitle>
          </ItemContent>
        </Item>
      ) : null}
    </>
  )
}
