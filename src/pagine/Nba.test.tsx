import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { DatiNba } from '../nba'
import { Nba } from './Nba'

const { leggi, chiama } = vi.hoisted(() => ({ leggi: vi.fn(), chiama: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))
vi.mock('../nba', async (vero) => ({ ...(await vero<object>()), leggiNba: leggi }))
vi.mock('../schermo', () => ({ useSchermoLargo: () => false }))

// Squadre inventate; una Lega da due squadre che deve arrivare a 1.400.
const dati = (altro: Partial<DatiNba> = {}): DatiNba => ({
  stagione: { anno: 2026, nome: '2026/27' },
  squadre: new Map([
    [1, 'Atletico Esempio'],
    [2, 'Real Prova'],
  ]),
  obiettivo: 1400,
  confermato: false,
  manca: null,
  righe: [
    { squadra: 2, posizione: 1, valore_rosa: 700, crediti: 30, base: 20, quota: -30, importo: -10 },
    { squadra: 1, posizione: 2, valore_rosa: 680, crediti: -10, base: 40, quota: -30, importo: 10 },
  ],
  senza_fvm: [],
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
        <Nba />
      </MemoryRouter>
    </ContestoSessione>,
  )

test('solo il Triumvirato', () => {
  apri(false)
  screen.getByText(/riservata al Triumvirato/)
})

test('se manca qualcosa dice che cosa e dove andare', async () => {
  leggi.mockResolvedValue(
    dati({ manca: 'Mancano i crediti residui di giugno, da leggere su Leghe', righe: [] }),
  )
  apri()
  await screen.findByText(/Mancano i crediti residui/)
  expect(screen.getByRole('link', { name: /dati da Leghe/i }).getAttribute('href')).toBe(
    '/altro/dati-leghe',
  )
  expect(screen.queryByRole('button')).toBeNull()
})

test('si vedono i passaggi e si confermano gli importi mostrati, in due tocchi', async () => {
  leggi.mockResolvedValue(dati({ senza_fvm: ['Rossi'] }))
  apri()
  await screen.findByText('1. Real Prova')
  screen.getByText('Partenza +20, quota −30')
  screen.getByText(/Rossi: non è più in lista, quindi conta al prezzo/)
  fireEvent.click(screen.getByRole('button', { name: 'Conferma l’NBA' }))
  expect(chiama).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Sì, conferma per tutti' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('nba_conferma', {
      p_importi: [
        { squadra: 2, importo: -10 },
        { squadra: 1, importo: 10 },
      ],
    }),
  )
})

test('un NBA confermato si può annullare con un motivo', async () => {
  leggi.mockResolvedValue(dati({ confermato: true }))
  apri()
  fireEvent.click(await screen.findByRole('button', { name: 'Annulla l’NBA' }))
  fireEvent.change(screen.getByLabelText('Perché lo annulli?'), { target: { value: 'Errore' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sì, annulla' }))
  await waitFor(() => expect(chiama).toHaveBeenCalledWith('nba_annulla', { p_motivo: 'Errore' }))
})
