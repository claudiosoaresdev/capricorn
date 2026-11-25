import { describe, expect, it } from 'vitest'

import { apiError } from '@/testing/api-error'

import {
  acceptInviteSchema,
  apiPasswordError,
  forgotPasswordSchema,
  loginCodeSchema,
  loginSchema,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_CHARS,
  passwordBytes,
  passwordChars,
  recoveryCodeSchema,
  requestLoginCodeSchema,
  resetPasswordSchema,
  sameEmail,
  signUpSchema,
  twoFactorCodeSchema,
} from './auth'

/** Mensagens (chaves de tradução) dos erros de um resultado. */
function messagesOf(result: {
  success: boolean
  error?: { issues: { path: PropertyKey[]; message: string }[] }
}) {
  return (result.error?.issues ?? []).map(
    (issue) => `${issue.path.join('.')}:${issue.message}`,
  )
}

const valid = {
  name: 'Claudio Soares',
  email: 'claudio@capricornlabs.dev',
  confirmEmail: 'claudio@capricornlabs.dev',
  password: 'senha-bem-longa',
}

describe('regras de senha', () => {
  it('mínimo 12 code points e máximo 72 bytes (as da API)', () => {
    expect(PASSWORD_MIN_CHARS).toBe(12)
    expect(PASSWORD_MAX_BYTES).toBe(72)
  })

  it('conta code points, não unidades UTF-16', () => {
    expect(passwordChars('🔒🔒')).toBe(2)
    expect(passwordChars('abc')).toBe(3)
  })

  it('conta bytes em UTF-8', () => {
    expect(passwordBytes('abc')).toBe(3)
    expect(passwordBytes('é')).toBe(2)
    expect(passwordBytes('🔒')).toBe(4)
  })
})

describe('signUpSchema', () => {
  it('aceita dados válidos e apara nome e e-mail', () => {
    const result = signUpSchema.safeParse({
      ...valid,
      name: '  Claudio  ',
      email: ' claudio@capricornlabs.dev ',
      confirmEmail: ' claudio@capricornlabs.dev ',
    })
    expect(result.success).toBe(true)
    expect(result.data).toEqual({
      ...valid,
      name: 'Claudio',
      email: 'claudio@capricornlabs.dev',
      confirmEmail: 'claudio@capricornlabs.dev',
    })
  })

  it('confirmação do e-mail: obrigatória e igual ao e-mail', () => {
    expect(
      messagesOf(signUpSchema.safeParse({ ...valid, confirmEmail: '  ' })),
    ).toEqual(['confirmEmail:confirmEmailRequired'])
    expect(
      messagesOf(
        signUpSchema.safeParse({
          ...valid,
          confirmEmail: 'claudia@capricornlabs.dev',
        }),
      ),
    ).toEqual(['confirmEmail:emailMismatch'])
  })

  it('compara os e-mails sem espaços nas pontas e sem caixa', () => {
    expect(
      signUpSchema.safeParse({
        ...valid,
        confirmEmail: '  Claudio@CapricornLabs.DEV ',
      }).success,
    ).toBe(true)
    expect(sameEmail(' A@b.dev', 'a@B.dev ')).toBe(true)
    expect(sameEmail('a@b.dev', 'a@c.dev')).toBe(false)
  })

  it('não apara a senha', () => {
    const result = signUpSchema.safeParse({
      ...valid,
      password: ' 12345678901 ',
    })
    expect(result.data?.password).toBe(' 12345678901 ')
  })

  it('nome obrigatório e até 100 caracteres', () => {
    expect(
      messagesOf(signUpSchema.safeParse({ ...valid, name: '   ' })),
    ).toEqual(['name:nameRequired'])
    expect(
      messagesOf(signUpSchema.safeParse({ ...valid, name: 'a'.repeat(101) })),
    ).toEqual(['name:nameTooLong'])
  })

  it('e-mail obrigatório e válido', () => {
    expect(
      messagesOf(
        signUpSchema.safeParse({ ...valid, email: '', confirmEmail: '' }),
      ),
    ).toEqual(['email:emailRequired', 'confirmEmail:confirmEmailRequired'])
    expect(
      messagesOf(
        signUpSchema.safeParse({
          ...valid,
          email: 'claudio@',
          confirmEmail: 'claudio@',
        }),
      ),
    ).toEqual(['email:emailInvalid'])
  })

  it('senha: obrigatória, mínimo 12 code points, máximo 72 bytes', () => {
    expect(
      messagesOf(signUpSchema.safeParse({ ...valid, password: '' })),
    ).toEqual(['password:passwordRequired'])
    expect(
      messagesOf(signUpSchema.safeParse({ ...valid, password: '12345678901' })),
    ).toEqual(['password:passwordTooShort'])
    // 11 emojis = 44 bytes, mas só 11 code points
    expect(
      messagesOf(
        signUpSchema.safeParse({ ...valid, password: '🔒'.repeat(11) }),
      ),
    ).toEqual(['password:passwordTooShort'])
    expect(
      signUpSchema.safeParse({ ...valid, password: '🔒'.repeat(12) }).success,
    ).toBe(true)
    expect(
      signUpSchema.safeParse({ ...valid, password: 'a'.repeat(72) }).success,
    ).toBe(true)
    expect(
      messagesOf(
        signUpSchema.safeParse({ ...valid, password: 'a'.repeat(73) }),
      ),
    ).toEqual(['password:passwordTooLong'])
    // 19 emojis = 76 bytes
    expect(
      messagesOf(
        signUpSchema.safeParse({ ...valid, password: '🔒'.repeat(19) }),
      ),
    ).toEqual(['password:passwordTooLong'])
  })
})

describe('forgotPasswordSchema', () => {
  it('só o e-mail, aparado', () => {
    expect(
      forgotPasswordSchema.safeParse({ email: ' ana@capricornlabs.dev ' }).data,
    ).toEqual({ email: 'ana@capricornlabs.dev' })
    expect(
      messagesOf(forgotPasswordSchema.safeParse({ email: 'ana' })),
    ).toEqual(['email:emailInvalid'])
  })
})

describe('resetPasswordSchema', () => {
  it('nova senha com as mesmas regras', () => {
    expect(
      resetPasswordSchema.safeParse({ newPassword: 'senha-bem-longa' }).success,
    ).toBe(true)
    expect(
      messagesOf(resetPasswordSchema.safeParse({ newPassword: 'curta' })),
    ).toEqual(['newPassword:passwordTooShort'])
  })
})

describe('apiPasswordError', () => {
  it('traduz as regras de senha da API para a mensagem do campo', () => {
    expect(apiPasswordError(apiError(422, 'weak_password'))).toBe(
      'passwordTooShort',
    )
    expect(apiPasswordError(apiError(422, 'password_too_long'))).toBe(
      'passwordTooLong',
    )
  })

  it('outros erros não são do campo de senha', () => {
    expect(apiPasswordError(apiError(422, 'invalid_request'))).toBeNull()
    expect(apiPasswordError(new Error('x'))).toBeNull()
  })
})

describe('loginSchema', () => {
  it('e-mail aparado e senha como veio (sem regra de tamanho)', () => {
    expect(
      loginSchema.parse({ email: ' ana@capricornlabs.dev ', password: ' x ' }),
    ).toEqual({ email: 'ana@capricornlabs.dev', password: ' x ' })
  })

  it('campos obrigatórios', () => {
    const result = loginSchema.safeParse({ email: '', password: '' })
    expect(result.success).toBe(false)
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'emailRequired',
      'passwordRequired',
    ])
  })
})

describe('twoFactorCodeSchema', () => {
  it('6 dígitos', () => {
    expect(twoFactorCodeSchema.parse({ code: '123456' })).toEqual({
      code: '123456',
    })
    for (const code of ['', '12345', '1234567', '12a456']) {
      const result = twoFactorCodeSchema.safeParse({ code })
      expect(result.error?.issues[0]?.message).toBe('codeInvalid')
    }
  })
})

describe('recoveryCodeSchema', () => {
  it('xxxx-xxxx, aparado, maiúsculas aceitas', () => {
    expect(recoveryCodeSchema.parse({ recoveryCode: ' K7QM-2x9d ' })).toEqual({
      recoveryCode: 'K7QM-2x9d',
    })
  })

  it('formato errado', () => {
    for (const recoveryCode of ['', 'k7qm2x9d', 'k7qm-2x9', 'k7q!-2x9d']) {
      const result = recoveryCodeSchema.safeParse({ recoveryCode })
      expect(result.error?.issues[0]?.message).toBe('recoveryCodeInvalid')
    }
  })
})

describe('requestLoginCodeSchema', () => {
  it('e-mail aparado e válido', () => {
    expect(
      requestLoginCodeSchema.parse({ email: ' ana@capricornlabs.dev ' }),
    ).toEqual({ email: 'ana@capricornlabs.dev' })
    expect(
      requestLoginCodeSchema.safeParse({ email: '' }).error?.issues[0]?.message,
    ).toBe('emailRequired')
    expect(
      requestLoginCodeSchema.safeParse({ email: 'ana' }).error?.issues[0]
        ?.message,
    ).toBe('emailInvalid')
  })
})

describe('loginCodeSchema', () => {
  it('6 dígitos', () => {
    expect(loginCodeSchema.parse({ code: '482913' })).toEqual({
      code: '482913',
    })
    for (const code of ['', '48291', '4829134', '48 913']) {
      const result = loginCodeSchema.safeParse({ code })
      expect(result.error?.issues[0]?.message).toBe('codeInvalid')
    }
  })
})

describe('acceptInviteSchema', () => {
  it('nome aparado e senha com as regras do cadastro', () => {
    expect(
      acceptInviteSchema.parse({
        name: ' Carla Dias ',
        password: 'senha-forte-12',
      }),
    ).toEqual({ name: 'Carla Dias', password: 'senha-forte-12' })
    const result = acceptInviteSchema.safeParse({ name: '', password: 'curta' })
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'nameRequired',
      'passwordTooShort',
    ])
  })
})
