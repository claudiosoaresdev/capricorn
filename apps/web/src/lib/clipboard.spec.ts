import { afterEach, describe, expect, it, vi } from 'vitest'

import { copyText } from './clipboard'

describe('copyText', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('copia e devolve true', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    await expect(copyText('abc')).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith('abc')
  })

  it('sem clipboard (contexto inseguro) devolve false', async () => {
    vi.stubGlobal('navigator', {})
    await expect(copyText('abc')).resolves.toBe(false)
  })

  it('permissão negada devolve false', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('nope')) },
    })
    await expect(copyText('abc')).resolves.toBe(false)
  })
})
