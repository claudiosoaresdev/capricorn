import { describe, expect, it } from 'vitest'

import en from '../../messages/en.json'
import es from '../../messages/es.json'
import ptBR from '../../messages/pt-BR.json'
import { apiErrorCodes } from '../lib/api/errors'
import { defaultLocale, locales, routing } from './routing'

const catalogs = { 'pt-BR': ptBR, en, es }

/** Caminhos "a.b.c" de todas as folhas do catálogo. */
function keysOf(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, child]) =>
    keysOf(child, prefix ? `${prefix}.${key}` : key),
  )
}

describe('i18n', () => {
  it('pt-BR é o padrão, sem prefixo na URL', () => {
    expect(defaultLocale).toBe('pt-BR')
    expect(routing.defaultLocale).toBe('pt-BR')
    expect(routing.localePrefix).toBe('as-needed')
    expect(locales).toEqual(['pt-BR', 'en', 'es'])
  })

  it('há um catálogo por locale', () => {
    expect(Object.keys(catalogs).sort()).toEqual([...locales].sort())
  })

  it.each(['en', 'es'] as const)('%s tem as mesmas chaves do pt-BR', (l) => {
    expect(keysOf(catalogs[l]).sort()).toEqual(keysOf(ptBR).sort())
  })

  it('todo código de erro da API tem mensagem, mais network e unknown', () => {
    for (const code of [...apiErrorCodes, 'network', 'unknown']) {
      for (const catalog of Object.values(catalogs)) {
        const messages: Record<string, string> = catalog.common.errors
        expect(messages[code], code).toEqual(expect.any(String))
      }
    }
  })

  it('nenhuma mensagem vazia', () => {
    for (const catalog of Object.values(catalogs)) {
      const leaves = keysOf(catalog).map((path) =>
        path
          .split('.')
          .reduce<unknown>(
            (node, key) => (node as Record<string, unknown>)[key],
            catalog,
          ),
      )
      for (const leaf of leaves) expect(leaf).toMatch(/\S/)
    }
  })
})
