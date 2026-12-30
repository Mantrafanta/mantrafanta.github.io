import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { componiSquadra, type InRosa } from '../rose'
import type { DatiSvincoli, Recupero } from '../svincoli'
import { Svincoli } from './Svincoli'

const { leggi, casi, liberi, chiedi } = vi.hoisted(() => ({
  leggi: vi.fn(),
  casi: vi.fn(),
  liberi: vi.fn(),
  chiedi: vi.fn(),
}))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../svincoli', async (vero) => ({
  ...(await vero<object>()),
  leggiSvincoli: leggi,
  leggiCasi: casi,
  leggiLiberi: liberi,
  chiediSvincolo: chiedi,
}))

// Giocatori e squadre inventati.
const giocatore = (id: number, nome: string, squadra: number): InRosa => ({
  giocatore: id,
  nome,
  reparto: 'P',
  ruoli: ['POR'],
  serie_a: null,
  proprietaria: squadra,
  squadra,
  prezzo: 13,
  prestito_al: null,
  contratto_al: null,
  contratto_anni: null,
  fvm: 12,
  u21: false,
})
const limiti = { rosa_min: 1, rosa_max: 40, portieri_min: 2 }
const tutti = [giocatore(1, 'Rossi', 1), giocatore(2, 'Neri', 1), giocatore(3, 'Verdi', 2)]
const dati = (aperto: boolean): DatiSvincoli => ({
  aperto,
  richieste: [],
  rose: {
    stagione: 2026,
    limiti,
    aggiornate: null,
    squadre: ['Atletico Esempio', 'Real Prova'].map((nome, i) =>
      componiSquadra({ id: i + 1, nome, presidente: null }, tutti, limiti),
    ),
  },
})
const recupero = (caso: Recupero['caso'], altro: Partial<Recupero> = {}): Recupero => ({
  caso,
  squadra: 1,
  base: 'prezzo',
  valore: 13,
  percento: 50,
  recupero: 7,
  vietato: null,
  ...altro,
})

beforeEach(() => {
  leggi.mockReset().mockResolvedValue(dati(false))
  casi
    .mockReset()
    .mockResolvedValue([
      recupero('volontario', { vietato: 'Il mercato è chiuso' }),
      recupero('estero', { percento: 100, recupero: 13 }),
    ])
  liberi.mockReset().mockResolvedValue([{ id: 8, nome: 'Libero', ruoli: ['POR'], serie_a: 'Beta' }])
  chiedi.mockReset().mockResolvedValue(5)
})
afterEach(cleanup)

const apri = (squadra: number, triumvirato = false, indirizzo = '/') =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: {
          id: 'm',
          nome: 'M',
          squadra: { id: squadra, nome: 'X' },
          triumvirato,
          admin: false,
        },
      }}
    >
      <MemoryRouter initialEntries={[indirizzo]}>
        <Svincoli />
      </MemoryRouter>
    </ContestoSessione>,
  )
const scrivi = (campo: string, value: string) =>
  fireEvent.change(screen.getByLabelText(campo), { target: { value } })
const invia = () => fireEvent.click(screen.getByRole('button', { name: 'Chiedi lo svincolo' }))

test('a mercato chiuso chi va all’estero si sostituisce, e si avvisa se la rosa è fuori limite', async () => {
  apri(1)
  await screen.findByLabelText('Giocatore')
  expect(screen.queryByText(/Verdi/)).toBeNull()
  scrivi('Giocatore', '1')
  expect(await screen.findByLabelText(/Svincolo volontario/)).toHaveProperty('disabled', true)
  screen.getByText('+13 cr')
  screen.getByText('1 portiere, il minimo è 2.')
  scrivi('Sostituto', '8')
  expect(screen.queryByText('1 portiere, il minimo è 2.')).toBeNull()
  scrivi('Quanto è costato', '4')
  invia()
  await waitFor(() => expect(chiedi).toHaveBeenCalledWith(1, 'estero', { giocatore: 8, prezzo: 4 }))
})

test('a mercato aperto non c’è il sostituto', async () => {
  leggi.mockResolvedValue(dati(true))
  casi.mockResolvedValue([recupero('volontario'), recupero('estero')])
  apri(1, false, '/?giocatore=2')
  await screen.findByLabelText(/Svincolo volontario/)
  fireEvent.click(screen.getByLabelText(/Va all’estero/))
  expect(screen.queryByLabelText('Sostituto')).toBeNull()
  invia()
  await waitFor(() => expect(chiedi).toHaveBeenCalledWith(2, 'estero', undefined))
})

test('il giocatore di un altro lo svincola solo il Triumvirato', async () => {
  apri(1, false, '/?giocatore=3')
  expect(await screen.findByLabelText('Giocatore')).toHaveProperty('value', '')
  cleanup()
  apri(1, true, '/?giocatore=3')
  expect(await screen.findByLabelText('Squadra')).toHaveProperty('value', '2')
  screen.getByText('Lo registri come Triumvirato, per conto della squadra.')
  expect(screen.getByLabelText('Giocatore')).toHaveProperty('value', '3')
})
