import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api/client'
import type { CompanyRole, SpendingView } from '@/lib/api/types'
import { getCurrentUser } from '@/services/session.service'
import { useCompanyStore } from '@/stores/company-store'
import { apiError } from '@/testing/api-error'
import { sessionAs } from '@/testing/hire-fixtures'
import { renderWithProviders } from '@/testing/providers'
import { spendingSquad, spendingView } from '@/testing/spending-fixtures'

import { LimitsView } from './limits-view'

vi.mock('@/services/session.service', () => ({ getCurrentUser: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => ({}) }))
vi.mock('@/lib/api/client', () => ({ api: { get: vi.fn(), put: vi.fn() } }))
const get = vi.mocked(api.get)
const put = vi.mocked(api.put)

let view: SpendingView = spendingView()

function renderView(role: CompanyRole = 'owner') {
  vi.mocked(getCurrentUser).mockResolvedValue(sessionAs(role))
  return renderWithProviders(<LimitsView />)
}

const company = (over: Partial<SpendingView['company']>) => ({
  ...spendingView().company,
  ...over,
})

const row = (squad: string) =>
  screen.getByRole('row', { name: new RegExp(`^${squad}`) })

const editSquad = (squad: string) =>
  screen.findByRole('button', { name: `Editar limite do ${squad}` })

const dialog = () => screen.findByRole('dialog')

describe('LimitsView', () => {
  beforeEach(() => {
    get.mockReset()
    put.mockReset()
    useCompanyStore.setState({ lastCompanyId: null })
    view = spendingView()
    get.mockImplementation(async () => ({ data: view }))
  })

  it('mostra o mês, a empresa, os squads e para onde foi', async () => {
    renderView()
    expect(
      await screen.findByRole('heading', { name: 'Limites do mês' }),
    ).toBeDefined()
    expect(screen.getByText('novembro · renova em 5 dias')).toBeDefined()
    expect(get).toHaveBeenCalledWith('/companies/c1/spending')

    const card = screen.getByRole('region', {
      name: 'Capricorn Labs · Empresa',
    })
    expect(within(card).getByText('62%')).toBeDefined()
    expect(within(card).getByText('US$ 1.240')).toBeDefined()
    expect(within(card).getByText('de US$ 2.000')).toBeDefined()
    expect(
      within(card).getByText('Sobram US$ 760 · média de US$ 48 por dia'),
    ).toBeDefined()
    expect(within(card).getByText('aviso em 80%')).toBeDefined()
    expect(
      screen.getByRole('button', { name: 'Editar limite da empresa' }),
    ).toBeDefined()

    expect(screen.getByText('Squads · 3')).toBeDefined()
    const docs = row('Squad Docs')
    expect(within(docs).getByText('Tecnologia')).toBeDefined()
    expect(within(docs).getByText('78%')).toBeDefined()
    expect(within(docs).getByText('US$ 312 / 400')).toBeDefined()
    const tests = row('Squad Testes')
    expect(
      within(tests).getByText('Tecnologia · usa o limite da empresa'),
    ).toBeDefined()
    expect(within(tests).getByText('Sem limite')).toBeDefined()
    expect(within(tests).getByRole('button', { name: 'Definir' })).toBeDefined()
    expect(within(tests).getByText('US$ 224')).toBeDefined()

    const panel = screen.getByRole('complementary', { name: 'Para onde foi' })
    expect(within(panel).getByText('Modelos')).toBeDefined()
    expect(within(panel).getByText('US$ 486')).toBeDefined()
    expect(within(panel).getByText('claude -p')).toBeDefined()
    expect(within(panel).getByText('estimado')).toBeDefined()
    expect(
      within(panel).getByText(
        'O claude -p usa o login do seu terminal; aqui é uma estimativa.',
      ),
    ).toBeDefined()
    expect(within(panel).getByText('Mídia')).toBeDefined()
    expect(within(panel).getByText('Quem mais gastou')).toBeDefined()
    expect(within(panel).getByText('Nyx')).toBeDefined()
    expect(within(panel).getByText('US$ 141')).toBeDefined()
    expect(within(panel).getByText('US$ 77,50')).toBeDefined()
  })

  it('squad em 84% mostra Atenção e a barra amarela', async () => {
    renderView()
    await editSquad('Squad Lançamentos')
    const launches = row('Squad Lançamentos')
    expect(within(launches).getByText('Atenção')).toBeDefined()
    expect(within(launches).getByText('84%').className).toContain(
      'text-warn-text',
    )
    const bar = within(launches).getByRole('progressbar', {
      name: 'Uso do limite do Squad Lançamentos',
    })
    expect(bar.className).toContain('bg-warn')
    // squad em 80% sozinho não vira faixa: só a etiqueta
    expect(screen.queryByText(/Atenção · a empresa/)).toBeNull()
    expect(
      within(row('Squad Docs')).getByRole('progressbar').className,
    ).not.toContain('bg-warn')
  })

  it('empresa em 84%: faixa de atenção, barra amarela e Aumentar limite', async () => {
    view = spendingView({
      company: company({
        spentUsd: 1680,
        state: 'warning',
        averagePerDayUsd: 80,
      }),
    })
    renderView()
    expect(
      await screen.findByText('Atenção · a empresa usou 84% do limite do mês'),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Os agentes seguem trabalhando. Em US$ 2.000 todos param com "Sem crédito" até o dia 1.',
      ),
    ).toBeDefined()
    expect(
      screen.getByText('Sobram US$ 320 · no ritmo de hoje acaba em 4 dias'),
    ).toBeDefined()
    expect(screen.getByText('passou de 80%')).toBeDefined()
    expect(
      screen.getByRole('progressbar', { name: 'Uso do limite da empresa' })
        .className,
    ).toContain('bg-warn')

    fireEvent.click(screen.getByRole('button', { name: 'Aumentar limite' }))
    expect(
      within(await dialog()).getByRole('heading', {
        name: 'Limite da empresa',
      }),
    ).toBeDefined()
  })

  it('empresa em 80% sem gasto por dia não estima quando acaba', async () => {
    view = spendingView({
      company: company({
        spentUsd: 1600,
        state: 'warning',
        averagePerDayUsd: 0,
      }),
    })
    renderView()
    expect(
      await screen.findByText('Sobram US$ 400 · média de US$ 0 por dia'),
    ).toBeDefined()
  })

  it('squad em 100%: Sem crédito, a mensagem e Aumentar limite do squad', async () => {
    view = spendingView({
      company: company({ spentUsd: 1320 }),
      squads: [
        spendingSquad({ spentUsd: 500, state: 'exhausted' }),
        spendingSquad({
          id: 's9',
          name: 'Squad Busca',
          state: 'exhausted',
          spentUsd: 900,
        }),
      ],
    })
    renderView()
    const alert = await screen.findByRole('alert')
    expect(within(alert).getByText('Sem crédito')).toBeDefined()
    expect(
      within(alert).getByText(
        'Os agentes de Squad Lançamentos pararam: o limite do mês acabou.',
      ),
    ).toBeDefined()
    expect(
      within(alert).getByText(
        'Os outros squads seguem. Voltam a rodar com limite maior ou no dia 1.',
      ),
    ).toBeDefined()
    expect(
      screen.getByText('Sobram US$ 680 para os outros squads'),
    ).toBeDefined()
    const launches = row('Squad Lançamentos')
    expect(within(launches).getByText('Sem crédito')).toBeDefined()
    expect(within(launches).getByText('100%')).toBeDefined()
    // passou do limite: a barra para cheia, o número conta tudo
    expect(within(row('Squad Busca')).getByText('180%')).toBeDefined()

    fireEvent.click(
      within(alert).getByRole('button', { name: 'Aumentar limite' }),
    )
    expect(
      within(await dialog()).getByRole('heading', {
        name: 'Limite do Squad Lançamentos',
      }),
    ).toBeDefined()
  })

  it('empresa em 100%: todos pararam', async () => {
    view = spendingView({
      company: company({ spentUsd: 2000, state: 'exhausted' }),
    })
    renderView()
    const alert = await screen.findByRole('alert')
    expect(
      within(alert).getByText(
        'Os agentes pararam: o limite do mês da empresa acabou.',
      ),
    ).toBeDefined()
    expect(
      within(alert).getByText('Voltam a rodar com limite maior ou no dia 1.'),
    ).toBeDefined()
    const card = screen.getByRole('region', {
      name: 'Capricorn Labs · Empresa',
    })
    expect(within(card).getByText('Sem crédito')).toBeDefined()
    expect(within(card).getByText('Sobram US$ 0')).toBeDefined()
    expect(within(card).getByRole('progressbar').className).toContain(
      'bg-danger',
    )
  })

  it('membro vê os números sem lápis nem Aumentar limite', async () => {
    view = spendingView({
      company: company({ spentUsd: 1680, state: 'warning' }),
      squads: [
        spendingSquad({ spentUsd: 500, state: 'exhausted' }),
        spendingSquad({
          id: 's3',
          name: 'Squad Testes',
          limitUsd: null,
          state: 'unlimited',
        }),
      ],
    })
    renderView('member')
    expect(
      await screen.findByText('Só Dono ou Admin mudam limites'),
    ).toBeDefined()
    expect(screen.getByText('US$ 1.680')).toBeDefined()
    expect(
      within(row('Squad Lançamentos')).getByText('US$ 500 / 500'),
    ).toBeDefined()
    expect(
      within(row('Squad Testes')).getByText('Sem limite próprio'),
    ).toBeDefined()
    expect(screen.getByRole('alert')).toBeDefined()
    expect(screen.queryByRole('button', { name: /limite/i })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Definir' })).toBeNull()
  })

  it('membro sem limite da empresa: só o gasto, sem Definir limite', async () => {
    view = spendingView({
      company: company({ limitUsd: null, state: 'unlimited' }),
    })
    renderView('member')
    expect(await screen.findByText('gastos em novembro')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Definir limite' })).toBeNull()
  })

  it('salvando mostra o andamento; Esc fecha o diálogo', async () => {
    put.mockReturnValueOnce(new Promise(() => {}))
    renderView()
    fireEvent.click(await editSquad('Squad Docs'))
    const box = await dialog()
    fireEvent.click(within(box).getByRole('button', { name: 'Salvar limite' }))
    expect(
      await within(box).findByRole('button', { name: 'Salvando…' }),
    ).toBeDefined()
    fireEvent.keyDown(box, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('sem limite da empresa: o gasto aparece e dá para definir', async () => {
    view = spendingView({
      company: company({ limitUsd: null, state: 'unlimited' }),
    })
    renderView()
    expect(await screen.findByText('gastos em novembro')).toBeDefined()
    expect(
      screen.getByText(
        'Sem limite definido. O gasto aparece aqui, mas nada avisa nem pausa os agentes.',
      ),
    ).toBeDefined()
    expect(
      screen.getByRole('button', { name: 'Definir limite da empresa' }),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Definir limite' }))
    const box = await dialog()
    expect(
      within(box).getByRole('heading', { name: 'Limite da empresa' }),
    ).toBeDefined()
    // sem limite atual não há o que tirar
    expect(
      within(box).queryByRole('button', { name: 'Tirar limite' }),
    ).toBeNull()
    fireEvent.click(within(box).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // squad sem limite com a empresa sem limite: nada de teto no diálogo
    fireEvent.click(
      within(row('Squad Testes')).getByRole('button', { name: 'Definir' }),
    )
    const squadBox = await dialog()
    expect(
      within(squadBox).getByRole('heading', { name: 'Limite do Squad Testes' }),
    ).toBeDefined()
    expect(within(squadBox).queryByText(/Não pode passar/)).toBeNull()
  })

  it('422 limit_above_company aparece no campo do diálogo', async () => {
    put.mockRejectedValueOnce(apiError(422, 'limit_above_company'))
    renderView()
    fireEvent.click(await editSquad('Squad Lançamentos'))
    const box = await dialog()
    expect(within(box).getByText('Gasto neste mês: US$ 420.')).toBeDefined()
    const input = within(box).getByLabelText(
      'Limite por mês',
    ) as HTMLInputElement
    expect(input.value).toBe('500')
    expect(
      within(box).getByText(
        'Não pode passar de US$ 2.000, o limite da empresa.',
      ),
    ).toBeDefined()

    fireEvent.change(input, { target: { value: '2500' } })
    expect(within(box).getByText('Com US$ 2.500 o squad fica em')).toBeDefined()
    expect(within(box).getByText('17%')).toBeDefined()
    expect(
      within(box).getByText(
        'Aviso em US$ 2.000 (80%) · pausa em US$ 2.500 (100%)',
      ),
    ).toBeDefined()
    fireEvent.click(within(box).getByRole('button', { name: 'Salvar limite' }))

    await waitFor(() => expect(input.getAttribute('aria-invalid')).toBe('true'))
    expect(put).toHaveBeenCalledWith('/companies/c1/squads/s1/spending/limit', {
      amountUsd: 2500,
    })
    const error = within(box).getByText(
      'Não pode passar de US$ 2.000, o limite da empresa.',
    )
    expect(error.closest('[data-slot="field-error"]')).not.toBeNull()
    expect(screen.getByRole('dialog')).toBeDefined()
  })

  it('422 sem limite da empresa na tela: a mensagem padrão no campo', async () => {
    view = spendingView({
      company: company({ limitUsd: null, state: 'unlimited' }),
    })
    put.mockRejectedValueOnce(apiError(422, 'limit_above_company'))
    renderView()
    fireEvent.click(
      within(
        await screen.findByRole('row', { name: /^Squad Testes/ }),
      ).getByRole('button', { name: 'Definir' }),
    )
    const box = await dialog()
    fireEvent.change(within(box).getByLabelText('Limite por mês'), {
      target: { value: '1.000' },
    })
    expect(within(box).getByText('Com US$ 1.000 o squad fica em')).toBeDefined()
    fireEvent.click(within(box).getByRole('button', { name: 'Salvar limite' }))
    expect(
      await within(box).findByText('Passou do limite da empresa.'),
    ).toBeDefined()
  })

  it('salvar troca os números e fecha o diálogo', async () => {
    const updated = spendingView({
      squads: [spendingSquad({ limitUsd: 700, state: 'ok' })],
    })
    put.mockResolvedValueOnce({ data: updated })
    renderView()
    fireEvent.click(await editSquad('Squad Lançamentos'))
    const box = await dialog()
    const input = within(box).getByLabelText('Limite por mês')
    fireEvent.change(input, { target: { value: '1.234,5' } })
    expect(
      within(box).getByText('Com US$ 1.234,50 o squad fica em'),
    ).toBeDefined()
    fireEvent.change(input, { target: { value: '700' } })
    expect(within(box).getByText('60%')).toBeDefined()
    expect(
      within(box).getByText('Aviso em US$ 560 (80%) · pausa em US$ 700 (100%)'),
    ).toBeDefined()
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(put).toHaveBeenCalledWith('/companies/c1/squads/s1/spending/limit', {
      amountUsd: 700,
    })
    expect(
      within(row('Squad Lançamentos')).getByText('US$ 420 / 700'),
    ).toBeDefined()
  })

  it('o diálogo confere o valor antes de mandar', async () => {
    renderView()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Editar limite da empresa' }),
    )
    const box = await dialog()
    const input = within(box).getByLabelText('Limite por mês')
    const save = within(box).getByRole('button', { name: 'Salvar limite' })
    // a empresa não tem teto acima dela
    expect(within(box).queryByText(/Não pode passar/)).toBeNull()

    const cases: [string, string][] = [
      ['', 'Informe o valor em US$.'],
      ['abc', 'Informe o valor em US$.'],
      ['0', 'Use no mínimo US$ 0,01.'],
      ['2000000', 'Use no máximo US$ 1.000.000.'],
      ['10,123', 'Use no máximo 2 casas decimais.'],
    ]
    for (const [value, message] of cases) {
      fireEvent.change(input, { target: { value } })
      fireEvent.click(save)
      expect(await within(box).findByText(message)).toBeDefined()
      expect(within(box).queryByText(/fica em/)).toBeNull()
    }
    expect(put).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: '3000' } })
    expect(
      within(box).getByText('Com US$ 3.000 a empresa fica em'),
    ).toBeDefined()
    expect(within(box).getByText('41%')).toBeDefined()
  })

  it('tirar o limite manda null', async () => {
    put.mockResolvedValueOnce({ data: spendingView() })
    renderView()
    fireEvent.click(await editSquad('Squad Docs'))
    const box = await dialog()
    fireEvent.click(within(box).getByRole('button', { name: 'Tirar limite' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(put).toHaveBeenCalledWith('/companies/c1/squads/s2/spending/limit', {
      amountUsd: null,
    })
  })

  it('outra falha ao salvar: aviso no diálogo', async () => {
    put.mockRejectedValueOnce(apiError(403, 'forbidden'))
    renderView()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Editar limite da empresa' }),
    )
    const box = await dialog()
    fireEvent.click(within(box).getByRole('button', { name: 'Salvar limite' }))
    expect(
      await within(box).findByText('Você não tem permissão para fazer isso.'),
    ).toBeDefined()
    expect(put).toHaveBeenCalledWith('/companies/c1/spending/limit', {
      amountUsd: 2000,
    })
  })

  it('sem squads, sem gasto e sem agentes: os vazios', async () => {
    view = spendingView({
      company: company({ spentUsd: 0 }),
      byKind: { models: 0, claudeCli: 0, media: 0 },
      squads: [],
      topAgents: [],
    })
    renderView()
    expect(await screen.findByText('Nenhum squad ainda.')).toBeDefined()
    expect(screen.getByText('Nenhum agente gastou neste mês.')).toBeDefined()
    expect(screen.getByText('Squads · 0')).toBeDefined()
    expect(screen.getAllByText('US$ 0').length).toBeGreaterThan(0)
  })

  it('carregando e falha ao carregar com tentar de novo', async () => {
    get.mockRejectedValueOnce(apiError(500, 'internal'))
    renderView()
    expect(screen.getByText('Carregando os limites…')).toBeDefined()
    expect(
      await screen.findByText('Não deu para carregar os limites.'),
    ).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(
      await screen.findByRole('heading', { name: 'Limites do mês' }),
    ).toBeDefined()
  })
})
