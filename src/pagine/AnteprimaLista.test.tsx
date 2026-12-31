import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { NellaLista } from '../importazione/riconosci'
import { AnteprimaLista } from './AnteprimaLista'

const { rpc, tabelle } = vi.hoisted(() => ({
  rpc: vi.fn(),
  tabelle: {} as Record<string, unknown[]>,
}))
vi.mock('../supabase', () => {
  const lettura = (tabella: string) => {
    const q: Record<string, unknown> = {}
    for (const f of ['select', 'order', 'range', 'eq', 'is', 'limit']) q[f] = () => q
    q.overrideTypes = () => Promise.resolve({ data: tabelle[tabella], error: null })
    return q
  }
  return { supabase: { rpc, from: lettura } }
})

const g = (id: number, nome: string): NellaLista => ({
  id,
  nome,
  reparto: 'C',
  ruoli: ['C'],
  serie_a: 'Alfa',
  fvm: 10,
  fuoriLista: false,
})
const fatto = vi.fn()

beforeEach(() => {
  fatto.mockReset()
  rpc.mockReset().mockResolvedValue({ data: 1, error: null })
  tabelle.giocatori = [
    { id: 1, nome: 'Rossi', reparto: 'C', ruoli: ['C'], serie_a: 'Alfa' },
    { id: 2, nome: 'Verdi', reparto: 'C', ruoli: ['C'], serie_a: 'Alfa' },
  ]
  tabelle.rose = [{ giocatore: 2 }]
  tabelle.caricamenti = []
})
afterEach(cleanup)

const apri = (lista: NellaLista[]) =>
  render(<AnteprimaLista nome="lista.xlsx" impronta="abc" lista={lista} fatto={fatto} />)

test('mostra le differenze e salva solo dopo la conferma', async () => {
  apri([g(1, 'Rossi'), g(3, 'Nuovo')])
  expect(await screen.findByText('In rosa: ci resta')).toBeTruthy()
  expect(rpc).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Conferma e salva' }))
  await waitFor(() =>
    expect(fatto).toHaveBeenCalledWith('Nuovi: 1, modificati: 0, usciti: 1', false),
  )
  expect(rpc).toHaveBeenCalledWith(
    'lista_importa',
    expect.objectContaining({
      p_file: 'lista.xlsx',
      p_impronta: 'abc',
      p_momento: null,
      p_data: null,
    }),
  )
})

test('con un caso aperto non si conferma', async () => {
  apri([g(1, 'Bianchi'), g(2, 'Verdi')])
  const bottone = await screen.findByRole<HTMLButtonElement>('button', {
    name: 'Conferma: prima risolvi 1 caso',
  })
  expect(bottone.disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Sì, aggiorna' }))
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Conferma e salva' }).disabled).toBe(
    false,
  )
})

test('se il database rifiuta, lo dice e non segna la lista come caricata', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Il FVM è già salvato' } })
  tabelle.caricamenti = [{ tipo: 'lista', file: 'prima.xlsx', creato_il: '2026-12-30T10:00:00Z' }]
  apri([g(1, 'Rossi'), g(2, 'Verdi')])
  expect(await screen.findByText('Hai già caricato questo file')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Vuoi salvare anche il FVM?'), {
    target: { value: 'giugno' },
  })
  fireEvent.change(screen.getByLabelText('Data del FVM'), { target: { value: '2026-06-10' } })
  fireEvent.click(screen.getByRole('button', { name: 'Conferma e salva' }))
  expect(await screen.findByText('Il FVM è già salvato')).toBeTruthy()
  expect(rpc.mock.calls[0]![1]).toMatchObject({ p_momento: 'giugno', p_data: '2026-06-10' })
  expect(fatto).not.toHaveBeenCalled()
})
