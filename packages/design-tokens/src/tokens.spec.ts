import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  colorFor,
  darkColors,
  lightColors,
  rankBars,
  rankForScore,
} from './tokens.ts'

const css = readFileSync(new URL('./theme.css', import.meta.url), 'utf8')
const themeBlock = css.slice(css.indexOf('@theme'), css.indexOf('@layer base'))
const darkBlock = css.slice(css.indexOf("[data-theme='dark'] {"))

describe('theme.css e tokens.ts em sincronia', () => {
  it.each(Object.entries(lightColors))(
    'claro: --color-%s = %s',
    (name, value) => {
      expect(themeBlock).toContain(`--color-${name}: ${value};`)
    },
  )

  it.each(Object.entries(darkColors))(
    'escuro: --color-%s = %s',
    (name, value) => {
      expect(darkBlock).toContain(`--color-${name}: ${value};`)
    },
  )

  it('não tem cor no CSS que falte no TypeScript', () => {
    const names = [...themeBlock.matchAll(/--color-([a-z0-9-]+):/g)].map(
      (m) => m[1],
    )
    const known = new Set([
      ...Object.keys(lightColors),
      'rank-recruta',
      'rank-operador',
      'rank-especialista',
      'rank-elite',
      'rank-lenda',
    ])
    expect(names.filter((n) => !known.has(n as string))).toEqual([])
  })
})

describe('colorFor', () => {
  it('usa o valor escuro quando o papel muda', () => {
    expect(colorFor('primary', 'dark')).toBe('#ff2e88')
  })

  it('cai no claro quando o papel não muda no escuro', () => {
    expect(colorFor('brand-acid', 'dark')).toBe('#a3ff12')
  })
})

describe('ranks', () => {
  it('desenha as barras pelo nível', () => {
    expect(rankBars('especialista')).toBe('▮▮▮')
    expect(rankBars('lenda')).toBe('▮▮▮▮▮')
  })

  it('acha o rank pela nota e quanto falta para o próximo', () => {
    const { rank, next, missing } = rankForScore(74)
    expect(rank.id).toBe('especialista')
    expect(next?.id).toBe('elite')
    expect(missing).toBe(11)
  })

  it('Lenda não tem próximo rank', () => {
    expect(rankForScore(100)).toMatchObject({ next: null, missing: 0 })
  })

  it('limita notas fora de 0–100', () => {
    expect(rankForScore(-5).rank.id).toBe('recruta')
  })
})

describe('contraste mínimo do placeholder', () => {
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    const [r, g, b] = c.map((v) =>
      v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
    ) as [number, number, number]
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]
    return (hi + 0.05) / (lo + 0.05)
  }

  it('passa de 4,5:1 nos dois temas e fica mais claro que text-muted', () => {
    expect(
      ratio(lightColors['text-placeholder'], lightColors.surface),
    ).toBeGreaterThan(4.5)
    expect(
      ratio(darkColors['text-placeholder'], darkColors.surface),
    ).toBeGreaterThan(4.5)
    expect(
      ratio(lightColors['text-muted'], lightColors.surface),
    ).toBeGreaterThan(
      ratio(lightColors['text-placeholder'], lightColors.surface),
    )
  })
})
