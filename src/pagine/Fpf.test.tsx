import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { DatiFpf } from '../fpf'
import { Fpf } from './Fpf'

const { leggi, chiama } = vi.hoisted(() => ({ leggi: vi.fn(), chiama: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))
vi.mock('../fpf', async (vero) => ({ ...(await vero<object>()), leggiFpf: leggi }))
vi.mock('../schermo', () => ({ useSchermoLargo: () => false }))

const dati = (altro: Partial<DatiFpf> = {}): DatiFpf => ({
  stagione: 2026,
  dal: '2027-02-05',
  al: '2027-08-28',
  confermato: false,
  manca: [],
  squadre: new Map([
    [1, 'Atletico Esempio'],
    [2, 'Real Prova'],
  ]),
  righe: [
    { squadra: 1, voci: { residuo: -20, nba: -31 }, totale: -51, prima: 0, dopo: -0.5 },
    { squadra: 2, voci: { residuo: 30, gol: 19 }, totale: 49, prima: 0.5, dopo: 0.5 },
  ],
  movimenti: {},
  ...altro,
})

beforeEach(() => {
  chiama.mockReset().mockResolvedValue(null)
  leggi.mockReset().mockResolvedValue(dati())
})
afterEach(cleanup)

const apri = (triumvirato = true) =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra: null, triumvirato, admin: true },
      }}
    >
      <MemoryRouter>
        <Fpf />
      </MemoryRouter>
    </ContestoSessione>,
  )

test('solo il Triumvirato', () => {
  apri(false)
  screen.getByText(/riservata al Triumvirato/)
})

test('mostra le voci e come cambia il fattore casa', async () => {
  apri()
  await screen.findByText('Fattore casa 2027/28')
  screen.getByText('Residuo di gennaio −20, NBA −31')
  screen.getByText('da 0 a −0,5')
  screen.getByText('resta +0,5')
})

test('se manca qualcosa si vedono i numeri ma non si conferma', async () => {
  leggi.mockResolvedValue(dati({ manca: ['Mancano i crediti residui di gennaio'] }))
  apri()
  await screen.findByText(/Mancano i crediti residui di gennaio/)
  screen.getByText('Real Prova')
  expect(screen.getByRole('link', { name: /dati da Leghe/i }).getAttribute('href')).toBe(
    '/altro/dati-leghe',
  )
  expect(screen.queryByRole('button')).toBeNull()
})

test('si confermano i totali mostrati, in due tocchi', async () => {
  apri()
  fireEvent.click(await screen.findByRole('button', { name: 'Conferma l’FPF' }))
  expect(chiama).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Sì, conferma per tutti' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('fpf_conferma', {
      p_totali: [
        { squadra: 1, totale: -51 },
        { squadra: 2, totale: 49 },
      ],
    }),
  )
})
