'use client'

import { useTranslations } from 'next-intl'

import { LockIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Link } from '@/i18n/navigation'

import { HireFrame, panelButton } from './hire-frame'

/**
 * Entrada de quem é Membro (Paper "Entrada · forbidden"): cadeado, "Só Dono e
 * Admin contratam agentes." e a volta para a Empresa. A API também responde
 * 403 a uma chamada direta.
 */
export function HireForbidden() {
  const t = useTranslations('hire.forbidden')
  return (
    <HireFrame step={null}>
      <Empty className="gap-5 p-12">
        <EmptyHeader className="max-w-[480px] gap-2">
          <EmptyMedia
            variant="icon"
            className="mb-3 size-14 rounded-lg bg-fill-1 text-text"
          >
            <LockIcon aria-hidden="true" className="size-6" strokeWidth={1.6} />
          </EmptyMedia>
          <EmptyTitle asChild>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-text">
              {t('title')}
            </h1>
          </EmptyTitle>
          <EmptyDescription className="text-md font-medium text-text-muted">
            {t('description')}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="gap-5">
          <Button className={panelButton} asChild>
            <Link href="/">{t('back')}</Link>
          </Button>
          <p className="font-mono text-2xs text-text-muted">{t('code')}</p>
        </EmptyContent>
      </Empty>
    </HireFrame>
  )
}
