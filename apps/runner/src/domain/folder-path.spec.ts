import { homedir } from 'node:os'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { normalizeFolderPath } from './folder-path.js'

describe('normalizeFolderPath', () => {
  it('tira separadores do fim e resolve . e ..', () => {
    expect(normalizeFolderPath('/code/site/')).toBe('/code/site')
    expect(normalizeFolderPath('/code/site//')).toBe('/code/site')
    expect(normalizeFolderPath('/code/./x/../site')).toBe('/code/site')
  })

  it('mantém a raiz /', () => {
    expect(normalizeFolderPath('/')).toBe('/')
    expect(normalizeFolderPath('//')).toBe('/')
  })

  it('expande ~ e ~/ para a pasta da pessoa', () => {
    expect(normalizeFolderPath('~', '/home/ana')).toBe('/home/ana')
    expect(normalizeFolderPath('~/code/', '/home/ana')).toBe('/home/ana/code')
  })

  it('~ no meio ou ~nome não é expandido', () => {
    expect(normalizeFolderPath('/a/~/b', '/home/ana')).toBe('/a/~/b')
    expect(normalizeFolderPath('~bia/x', '/home/ana')).toBe(resolve('~bia/x'))
  })

  it('usa a pasta da pessoa do sistema por padrão', () => {
    expect(normalizeFolderPath('~/x')).toBe(resolve(homedir(), 'x'))
  })
})
