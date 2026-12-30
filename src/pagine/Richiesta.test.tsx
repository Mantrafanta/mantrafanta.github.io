import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { DatiRichiesta } from '../dichiarazioni'
import { Richiesta } from './Richiesta'

const { leggi, chiama } = vi.hoisted(() => ({ leggi: vi.fn(), chiama: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))
vi.mock('../dichiarazioni', async (vero) => ({ ...(await vero<object>()), leggiRichiesta: leggi }))

// Giocatori e squadre inventati.
const dati = (altro: Partial<DatiRichiesta['richiesta']> = {}): DatiRichiesta => ({
  richiesta: {
    id: 9,
    tipo: 'estiva',
    squadra: 1,
    stagione: 2090,
    stato: 'inviata',
    obiettivo: null,
    caso: null,
    anni: null,
    inviata_il: '2090-08-01T10:00:00Z',
    motivo: null,
    autore: 'Marta',
    giocatori: [
      { giocatore: 1, nome: 'Rossi', come: 'conferma', importo: 110 },
      { giocatore: 2, nome: 'Gialli', come: 'u21', importo: null },
    ],
    ...altro,
  },
  squadra: 'Atletico Esempio',
  stagione: {
    anno: 2090,
    nome: '2090/91',
    stato: 'preparazione',
    asta_il: '2090-08-28',
    dichiarazioni_al: null,
    contratti_al: null,
    clausole_dal: null,
    coppa: null,
  },
  regole: {
    slot_ordinari: 8,
    slot_extra: 3,
    slot_u21_coppa: 1,
    triennali_max: 3,
    biennali_max: 5,
    bonus: [80, 55, 35, 20, 10],
    malus_percento: 200,
  },
  daVerificare: ['Gialli'],
})

beforeEach(() => {
  chiama.mockReset().mockResolvedValue(null)
  leggi.mockReset().mockResolvedValue(dati())
})
afterEach(cleanup)

const apri = (squadra: number, triumvirato = true) =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: {
          id: 'e',
          nome: 'Elio',
          squadra: { id: squadra, nome: 'X' },
          triumvirato,
          admin: false,
        },
      }}
    >
      <MemoryRouter initialEntries={['/r/9']}>
        <Routes>
          <Route path="r/:richiesta" element={<Richiesta />} />
        </Routes>
      </MemoryRouter>
    </ContestoSessione>,
  )
const premi = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))

test('il Triumvirato legge i costi e approva', async () => {
  apri(2)
  await screen.findByText('Età da verificare')
  screen.getByText('−110 cr')
  premi('Approva')
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('dichiarazione_approva', { p_dichiarazione: 9 }),
  )
})

test('per respingere serve un motivo', async () => {
  apri(2)
  await screen.findByText('Atletico Esempio', { exact: false })
  premi('Respingi')
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Sì, respingi' }).disabled).toBe(
    true,
  )
  fireEvent.change(screen.getByLabelText(/Perché la respingi/), {
    target: { value: 'Manca un U21' },
  })
  premi('Sì, respingi')
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('dichiarazione_respingi', {
      p_dichiarazione: 9,
      p_motivo: 'Manca un U21',
    }),
  )
})

test('una approvata si riapre fino all’asta', async () => {
  leggi.mockResolvedValue(dati({ stato: 'approvata' }))
  apri(2)
  await screen.findByRole('button', { name: 'Riapri' })
  expect(screen.queryByRole('button', { name: 'Approva' })).toBeNull()
})

test('la propria non si decide, e senza ruolo nemmeno quelle degli altri', async () => {
  apri(1)
  await screen.findByText('Non puoi deciderla tu')
  expect(screen.queryByRole('button')).toBeNull()
  cleanup()
  apri(2, false)
  await screen.findByText('Atletico Esempio', { exact: false })
  expect(screen.queryByRole('button')).toBeNull()
})
