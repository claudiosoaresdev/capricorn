import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { SignUpForm } from './sign-up-form'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: { href: string }) => <a href={href} {...props} />,
}))
const post = vi.mocked(api.post)

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function fillValid() {
  fill('Seu nome', 'Claudio Soares')
  fill('E-mail', 'claudio@capricornlabs.dev')
  fill('Senha', 'senha-bem-longa')
  fill('Confirmar senha', 'senha-bem-longa')
}

const submit = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }))

describe('SignUpForm', () => {
  beforeEach(() => post.mockReset())

  it('mostra o passo, os campos e o link para entrar', () => {
    renderWithProviders(<SignUpForm />)
    expect(screen.getByRole('heading', { name: 'Criar conta' })).toBeDefined()
    expect(screen.getByText('Passo 1 de 2')).toBeDefined()
    expect(
      screen.getByRole('link', { name: 'Entrar' }).getAttribute('href'),
    ).toBe('/sign-in')
  })

  it('valida sem chamar a API, com mensagens traduzidas', async () => {
    renderWithProviders(<SignUpForm />)
    fill('Senha', 'curta')
    submit()

    expect(await screen.findByText('Informe seu nome.')).toBeDefined()
    expect(screen.getByText('Informe o e-mail.')).toBeDefined()
    expect(screen.getByText('Confirme a senha.')).toBeDefined()
    expect(screen.getByText('Use pelo menos 12 caracteres.')).toBeDefined()
    expect(screen.getByLabelText('Senha').getAttribute('aria-invalid')).toBe(
      'true',
    )
    expect(post).not.toHaveBeenCalled()
  })

  it('aponta no campo de confirmação quando as senhas diferem', async () => {
    renderWithProviders(<SignUpForm />)
    fillValid()
    fill('Confirmar senha', 'senha-bem-longA')
    submit()

    expect(await screen.findByText('As senhas não são iguais.')).toBeDefined()
    expect(
      screen.getByLabelText('Confirmar senha').getAttribute('aria-invalid'),
    ).toBe('true')
    expect(post).not.toHaveBeenCalled()
  })

  it('senha e confirmação com o mesmo placeholder do entrar', () => {
    renderWithProviders(<SignUpForm />)
    expect(screen.getByLabelText('Senha').getAttribute('placeholder')).toBe(
      '*******',
    )
    expect(
      screen.getByLabelText('Confirmar senha').getAttribute('placeholder'),
    ).toBe('*******')
  })

  it('conta os caracteres da senha', () => {
    renderWithProviders(<SignUpForm />)
    expect(screen.getByText('0 de 12 caracteres no mínimo')).toBeDefined()
    fill('Senha', '🔒🔒🔒')
    expect(screen.getByText('3 de 12 caracteres no mínimo')).toBeDefined()
    fill('Senha', 'senha-bem-longa')
    expect(screen.getByText('15 caracteres · pronta')).toBeDefined()
  })

  it('mostra e esconde a senha', () => {
    renderWithProviders(<SignUpForm />)
    const input = screen.getByLabelText('Senha')
    expect(input.getAttribute('type')).toBe('password')
    // o primeiro "Mostrar a senha" é o da senha; o segundo, o da confirmação
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Mostrar a senha' })[0]!,
    )
    expect(input.getAttribute('type')).toBe('text')
    expect(screen.getByLabelText('Confirmar senha').getAttribute('type')).toBe(
      'password',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar a senha' }))
    expect(input.getAttribute('type')).toBe('password')
  })

  it('envia e mostra "Confira seu e-mail" com o endereço', async () => {
    post.mockResolvedValueOnce({ status: 202, data: '' })
    renderWithProviders(<SignUpForm />)
    fillValid()
    submit()

    expect(
      await screen.findByRole('heading', { name: 'Confira seu e-mail' }),
    ).toBeDefined()
    expect(screen.getByText(/claudio@capricornlabs\.dev/)).toBeDefined()
    expect(post).toHaveBeenCalledWith('/auth/signup', {
      name: 'Claudio Soares',
      email: 'claudio@capricornlabs.dev',
      password: 'senha-bem-longa',
    })
  })

  it('a senha não fica no cache de mutações depois do sucesso', async () => {
    post.mockResolvedValueOnce({ status: 202, data: '' })
    const { queryClient } = renderWithProviders(<SignUpForm />)
    fillValid()
    submit()
    await screen.findByRole('heading', { name: 'Confira seu e-mail' })

    await waitFor(() =>
      expect(
        JSON.stringify(
          queryClient
            .getMutationCache()
            .getAll()
            .map((m) => m.state.variables),
        ),
      ).not.toContain('senha-bem-longa'),
    )
  })

  it('"Corrigir e-mail" volta ao formulário com os dados', async () => {
    post.mockResolvedValueOnce({ status: 202, data: '' })
    renderWithProviders(<SignUpForm />)
    fillValid()
    submit()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Corrigir e-mail' }),
    )

    const email = await screen.findByLabelText('E-mail')
    expect((email as HTMLInputElement).value).toBe('claudio@capricornlabs.dev')
  })

  it('regra de senha da API vira erro no campo', async () => {
    post.mockRejectedValueOnce(apiError(422, 'password_too_long'))
    renderWithProviders(<SignUpForm />)
    fillValid()
    submit()

    // o único alerta é o FieldError do campo; nenhum aviso acima dos campos
    await waitFor(() =>
      expect(
        screen.getAllByRole('alert').map((alert) => alert.textContent),
      ).toEqual(['Senha longa demais. Use até 72 bytes.']),
    )
  })

  it('outros erros aparecem no aviso acima dos campos', async () => {
    post.mockRejectedValueOnce(apiError(429, 'rate_limited'))
    renderWithProviders(<SignUpForm />)
    fillValid()
    submit()

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(
        'Muitas tentativas. Espere um pouco e tente de novo.',
      ),
    )
  })
})
