import { getTranslations } from 'next-intl/server'

import { CapricornLogo } from './capricorn-logo'

/**
 * Painel da marca do shell de entrada (Paper): 560px, fundo brand-ink nos
 * dois temas; no escuro ganha a borda direita. Some abaixo de md (1024px).
 * É sempre escuro: `data-theme="dark"` faz os tokens (text-muted, border)
 * valerem os do Night City aqui dentro.
 */
export async function BrandPanel() {
  const t = await getTranslations('auth.brand')

  return (
    <aside
      data-theme="dark"
      className="sticky top-0 hidden h-svh w-[560px] shrink-0 flex-col justify-between overflow-hidden bg-brand-ink px-16 py-14 md:flex in-data-[theme=dark]:border-r in-data-[theme=dark]:border-border"
    >
      <div className="flex items-center gap-3.5">
        <CapricornLogo className="h-9 w-11 shrink-0" />
        <span className="font-display text-lg font-extrabold tracking-[0.04em] text-on-dark">
          CAPRICORN
        </span>
      </div>
      <div className="flex flex-col gap-5">
        <div className="h-[3px] w-10 bg-brand-pink" />
        <p className="font-display text-3xl font-bold tracking-tight text-on-dark">
          {t('titleLine1')}
          <br />
          {t('titleLine2')}
        </p>
        <p className="w-[360px] text-md text-text-muted">{t('description')}</p>
      </div>
      <p className="font-mono text-2xs tracking-caps text-text-muted">
        {t('hud')}
      </p>
    </aside>
  )
}
