import { describe, expect, it } from 'vitest'

import {
  changePasswordSchema,
  DEVICE_NAME_MAX_CHARS,
  disableTwoFactorSchema,
  renameSessionSchema,
  setupTwoFactorSchema,
} from './account'

function messagesOf(result: {
  error?: { issues: { path: PropertyKey[]; message: string }[] }
}) {
  return (result.error?.issues ?? []).map(
    (issue) => `${issue.path.join('.')}:${issue.message}`,
  )
}

describe('renameSessionSchema', () => {
  it('apara espaços e aceita até 40 caracteres', () => {
    expect(DEVICE_NAME_MAX_CHARS).toBe(40)
    expect(
      renameSessionSchema.parse({ deviceName: '  Mac do Claudio ' }),
    ).toEqual({ deviceName: 'Mac do Claudio' })
    expect(
      renameSessionSchema.safeParse({ deviceName: 'a'.repeat(40) }).success,
    ).toBe(true)
  })

  it('recusa vazio e mais de 40 (o mesmo Zod da API)', () => {
    expect(
      messagesOf(renameSessionSchema.safeParse({ deviceName: '   ' })),
    ).toEqual(['deviceName:deviceNameRequired'])
    expect(
      messagesOf(renameSessionSchema.safeParse({ deviceName: 'a'.repeat(41) })),
    ).toEqual(['deviceName:deviceNameTooLong'])
    // o Zod conta caracteres, não unidades UTF-16 (igual à API)
    expect(
      renameSessionSchema.safeParse({ deviceName: '😀'.repeat(40) }).success,
    ).toBe(true)
    expect(
      renameSessionSchema.safeParse({ deviceName: '😀'.repeat(41) }).success,
    ).toBe(false)
  })
})

describe('changePasswordSchema', () => {
  it('senha atual obrigatória e nova com as regras do cadastro', () => {
    expect(
      messagesOf(
        changePasswordSchema.safeParse({
          currentPassword: '',
          newPassword: 'curta',
        }),
      ),
    ).toEqual([
      'currentPassword:currentPasswordRequired',
      'newPassword:passwordTooShort',
    ])
    expect(
      changePasswordSchema.safeParse({
        currentPassword: 'x',
        newPassword: 'uma senha bem longa',
      }).success,
    ).toBe(true)
  })

  it('recusa nova senha acima de 72 bytes', () => {
    expect(
      messagesOf(
        changePasswordSchema.safeParse({
          currentPassword: 'x',
          newPassword: 'é'.repeat(40),
        }),
      ),
    ).toEqual(['newPassword:passwordTooLong'])
  })
})

describe('duas etapas', () => {
  it('setup pede a senha atual', () => {
    expect(
      messagesOf(setupTwoFactorSchema.safeParse({ currentPassword: '' })),
    ).toEqual(['currentPassword:currentPasswordRequired'])
  })

  it('desligar pede senha atual e código de 6 dígitos', () => {
    expect(
      messagesOf(
        disableTwoFactorSchema.safeParse({ currentPassword: '', code: '12a' }),
      ),
    ).toEqual(['currentPassword:currentPasswordRequired', 'code:codeInvalid'])
    expect(
      disableTwoFactorSchema.safeParse({ currentPassword: 'x', code: '123456' })
        .success,
    ).toBe(true)
  })
})
