import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Operazione } from '../registro'
import { Registro } from './Registro'

const { chiama } = vi.hoisted(() => ({ chiama: vi.fn() }))
vi.mock('../supabase', () => {
  const nomi: Record<string, object[]> = {
    squadre: [{ id: 1, nome: 'Squadra Uno' }],
    utenti: [{ id: 'u1', nome: 'Marta' }],
  }
  const from = (t: string) => ({
    select: () => ({ order: async () => ({ data: nomi[t], error: null }) }),
  })
  return { supabase: { from } }
})
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))

const operazione = (id: number, altro: Partial<Operazione> = {}): Operazione => ({
  id,
  quando: '2026-12-30T17:05:00Z',
  tipo: 'impostazioni',
  titolo: `Operazione ${id}`,
  testo: null,
  prima: null,
  dopo: null,
  motivo: null,
  chi: 'Marta',
  cosa: null,
  oggetto: null,
  ...altro,
})
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  chiama.mockReset()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
const apri = () =>
  render(
    <MemoryRouter>
      <Registro />
    </MemoryRouter>,
  )

test('ogni operazione dice chi, quando, prima e dopo, e porta alla sua pagina', async () => {
  chiama.mockResolvedValue([
    operazione(2, { titolo: 'Trattativa approvata', cosa: 'trattativa', oggetto: 9 }),
    operazione(1, { prima: '40 giocatori', dopo: '41 giocatori', motivo: 'Votato' }),
  ])
  apri()
  const riga = await screen.findByRole('link', { name: /Trattativa approvata/ })
  expect(riga.getAttribute('href')).toBe('/mercato/9')
  expect(screen.getByText('Da 40 giocatori a 41 giocatori')).toBeTruthy()
  expect(screen.getByText('Motivo: Votato')).toBeTruthy()
  expect(screen.getAllByText('Marta, 30/12/26, 18:05')).toHaveLength(2)
})

test('i filtri si applicano nel database e le pagine continuano da dove si era', async () => {
  chiama.mockResolvedValue(Array.from({ length: 50 }, (_, i) => operazione(100 - i)))
  apri()
  await screen.findByText('Operazione 51')
  fireEvent.change(screen.getByLabelText('Squadra'), { target: { value: '1' } })
  await waitFor(() =>
    expect(chiama).toHaveBeenLastCalledWith(
      'registro_leggi',
      expect.objectContaining({ p_squadra: 1, p_prima_di: null }),
    ),
  )
  chiama.mockResolvedValue([operazione(50)])
  fireEvent.click(await screen.findByRole('button', { name: 'Mostra le precedenti' }))
  expect(await screen.findByText('Operazione 50')).toBeTruthy()
  expect(chiama).toHaveBeenLastCalledWith(
    'registro_leggi',
    expect.objectContaining({ p_squadra: 1, p_prima_di: 51 }),
  )
  expect(screen.getByText('Operazione 100')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Mostra le precedenti' })).toBeNull()
})
