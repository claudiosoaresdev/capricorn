import { useState } from 'react'

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import { apiError } from '@/testing/api-error'
import { renderWithProviders } from '@/testing/providers'

import { InviteDialog } from './invite-dialog'

vi.mock('@/lib/api/client', () => ({ api: { post: vi.fn() } }))
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('sonner', () => ({ toast }))
const post = vi.mocked(api.post)

function renderDialog(roles: ('admin' | 'member')[] = ['admin', 'member']) {
  const onOpenChange = vi.fn()
  renderWithProviders(
    <InviteDialog
      open
      onOpenChange={onOpenChange}
      companyId="c1"
      companyName="Capricorn Labs"
      roles={roles}
      email="eu@x.dev"
    />,
  )
  const dialog = within(screen.getByRole('dialog'))
  return { onOpenChange, dialog }
}

describe('InviteDialog', () => {
  beforeEach(() => {
    post.mockReset()
    toast.success.mockReset()
  })

  it('valida o e-mail antes de enviar', async () => {
    const { dialog } = renderDialog()
    fireEvent.click(dialog.getByRole('button', { name: 'Enviar convite' }))
    expect(await dialog.findByText('Informe o e-mail.')).toBeDefined()

    fireEvent.change(dialog.getByLabelText('E-mail'), {
      target: { value: 'bia' },
    })
    fireEvent.click(dialog.getByRole('button', { name: 'Enviar convite' }))
    expect(await dialog.findByText('E-mail inválido.')).toBeDefined()
    expect(post).not.toHaveBeenCalled()
  })

  it('Membro é o padrão; envia, avisa e fecha', async () => {
    post.mockResolvedValueOnce({ data: { inviteId: 'i1' } })
    const { dialog, onOpenChange } = renderDialog()
    expect(
      dialog
        .getByRole('radio', { name: /Membro/ })
        .getAttribute('aria-checked'),
    ).toBe('true')

    fireEvent.change(dialog.getByLabelText('E-mail'), {
      target: { value: ' bia@x.dev ' },
    })
    fireEvent.click(dialog.getByRole('radio', { name: /Admin/ }))
    fireEvent.click(dialog.getByRole('button', { name: 'Enviar convite' }))

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/companies/c1/invites', {
        email: 'bia@x.dev',
        role: 'admin',
        projectIds: [],
      }),
    )
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Convite enviado para bia@x.dev.',
      ),
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('só oferece os papéis permitidos (nunca Dono)', () => {
    const { dialog } = renderDialog(['member'])
    expect(
      dialog.getAllByRole('radio').map((radio) => radio.getAttribute('value')),
    ).toEqual(['member'])
    expect(dialog.queryByRole('radio', { name: /Dono/ })).toBeNull()
  })

  it('409 already_member vira erro no campo de e-mail', async () => {
    post.mockRejectedValueOnce(apiError(409, 'already_member'))
    const { dialog } = renderDialog()
    fireEvent.change(dialog.getByLabelText('E-mail'), {
      target: { value: 'ana@x.dev' },
    })
    fireEvent.click(dialog.getByRole('button', { name: 'Enviar convite' }))

    expect(
      await dialog.findByText('Esta pessoa já faz parte da empresa.'),
    ).toBeDefined()
    expect(dialog.getByLabelText('E-mail').getAttribute('aria-invalid')).toBe(
      'true',
    )
  })

  it('422 email_not_verified pede para confirmar e oferece reenviar', async () => {
    post.mockRejectedValueOnce(apiError(422, 'email_not_verified'))
    const { dialog } = renderDialog()
    fireEvent.change(dialog.getByLabelText('E-mail'), {
      target: { value: 'bia@x.dev' },
    })
    fireEvent.click(dialog.getByRole('button', { name: 'Enviar convite' }))

    expect(
      await dialog.findByText('Confirme seu e-mail para convidar'),
    ).toBeDefined()
    expect(dialog.getByRole('button', { name: 'Reenviar' })).toBeDefined()
  })

  it('403 forbidden mostra o aviso geral', async () => {
    post.mockRejectedValueOnce(apiError(403, 'forbidden'))
    const { dialog } = renderDialog()
    fireEvent.change(dialog.getByLabelText('E-mail'), {
      target: { value: 'bia@x.dev' },
    })
    fireEvent.click(dialog.getByRole('button', { name: 'Enviar convite' }))

    expect(
      await dialog.findByText('Você não tem permissão para fazer isso.'),
    ).toBeDefined()
  })
})

describe('InviteDialog ao reabrir', () => {
  beforeEach(() => post.mockReset())

  it('começa com o formulário limpo', async () => {
    let setOpen: (open: boolean) => void = () => undefined
    function Harness() {
      const [open, set] = useState(true)
      setOpen = set
      return (
        <InviteDialog
          open={open}
          onOpenChange={set}
          companyId="c1"
          companyName="Capricorn Labs"
          roles={['admin', 'member']}
          email="eu@x.dev"
        />
      )
    }
    renderWithProviders(<Harness />)
    fireEvent.change(screen.getByLabelText('E-mail'), {
      target: { value: 'velho@x.dev' },
    })

    act(() => setOpen(false))
    act(() => setOpen(true))

    await waitFor(() =>
      expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe(
        '',
      ),
    )
  })
})
