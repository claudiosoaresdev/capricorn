import { describe, expect, it } from 'vitest'

import {
  describeUserAgent,
  DEVICE_NAME_MAX_CHARS,
  deviceNameFrom,
} from './device-name'
import { deviceNameFor } from './device-name-field'

const ua = {
  chromeMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  edgeWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  firefoxLinux:
    'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  operaWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  chromeOs:
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
}

describe('describeUserAgent', () => {
  it.each([
    [ua.chromeMac, 'Chrome', 'macOS'],
    [ua.safariMac, 'Safari', 'macOS'],
    [ua.edgeWin, 'Edge', 'Windows'],
    [ua.firefoxLinux, 'Firefox', 'Linux'],
    [ua.operaWin, 'Opera', 'Windows'],
    [ua.safariIphone, 'Safari', 'iOS'],
    [ua.chromeAndroid, 'Chrome', 'Android'],
    [ua.chromeOs, 'Chrome', 'ChromeOS'],
  ])('%s', (userAgent, browser, os) => {
    expect(describeUserAgent(userAgent)).toEqual({ browser, os })
  })

  it('desconhecido', () => {
    expect(describeUserAgent('curl/8.0')).toEqual({
      browser: null,
      os: null,
    })
    expect(describeUserAgent(null)).toEqual({ browser: null, os: null })
  })
})

describe('deviceNameFrom', () => {
  const format = ({ browser, os }: { browser: string; os: string }) =>
    `${browser} no ${os}`

  it('navegador e sistema', () => {
    expect(
      deviceNameFrom(ua.chromeMac, { format, fallback: 'Navegador' }),
    ).toBe('Chrome no macOS')
  })

  it('só um dos dois ou nenhum', () => {
    expect(
      deviceNameFrom('Mozilla/5.0 (Windows NT 10.0) Gecko', {
        format,
        fallback: 'Navegador',
      }),
    ).toBe('Windows')
    expect(deviceNameFrom('curl/8.0', { format, fallback: 'Navegador' })).toBe(
      'Navegador',
    )
  })

  it('limite conta unidades UTF-16 (como a API) sem partir emoji', () => {
    const name = deviceNameFrom(ua.chromeMac, {
      format: () => `${'a'.repeat(39)}😀😀`,
      fallback: 'Navegador',
    })
    expect(name).toBe('a'.repeat(39))
    expect(name.length).toBeLessThanOrEqual(DEVICE_NAME_MAX_CHARS)
  })

  it('corta em 40 caracteres e tira espaços', () => {
    const name = deviceNameFrom(ua.chromeMac, {
      format: () => `  ${'x'.repeat(60)}  `,
      fallback: 'Navegador',
    })
    expect(name).toHaveLength(DEVICE_NAME_MAX_CHARS)
    expect(name.startsWith('x')).toBe(true)
  })
})

describe('deviceNameFor', () => {
  it('nome enviado: aparado e com até 40 unidades UTF-16', () => {
    expect(deviceNameFor(`  ${'😀'.repeat(30)}  `, null).length).toBe(40)
    expect(deviceNameFor('  Mac  ', null)).toBe('Mac')
  })

  it('sem nome: derivado do User-Agent', () => {
    expect(deviceNameFor('   ', ua.firefoxLinux)).toBe('Firefox no Linux')
  })
})
