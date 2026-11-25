import { describe, expect, it } from 'vitest'

import { createCompanySchema, inviteSchema } from './company'

const issues = (result: { success: boolean; error?: { issues: unknown[] } }) =>
  result.success
    ? []
    : (result.error?.issues as { path: string[]; message: string }[]).map(
        (issue) => [issue.path.join('.'), issue.message],
      )

describe('createCompanySchema', () => {
  it('apara o nome e exige 1–100 caracteres (como a API)', () => {
    expect(createCompanySchema.parse({ name: '  Capricorn Labs ' })).toEqual({
      name: 'Capricorn Labs',
    })
    expect(issues(createCompanySchema.safeParse({ name: '   ' }))).toEqual([
      ['name', 'companyNameRequired'],
    ])
    expect(
      issues(createCompanySchema.safeParse({ name: 'x'.repeat(101) })),
    ).toEqual([['name', 'nameTooLong']])
  })
})

describe('inviteSchema', () => {
  it('e-mail obrigatório e válido; papel admin ou member', () => {
    expect(
      inviteSchema.parse({ email: ' bia@x.dev ', role: 'member' }),
    ).toEqual({ email: 'bia@x.dev', role: 'member' })
    expect(
      issues(inviteSchema.safeParse({ email: '', role: 'admin' })),
    ).toEqual([['email', 'emailRequired']])
    expect(
      issues(inviteSchema.safeParse({ email: 'bia', role: 'admin' })),
    ).toEqual([['email', 'emailInvalid']])
    expect(
      inviteSchema.safeParse({ email: 'bia@x.dev', role: 'owner' }).success,
    ).toBe(false)
  })
})
