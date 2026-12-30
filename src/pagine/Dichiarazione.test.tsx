import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { Candidato } from '../dichiarazioni'
import { DichiarazioneEstiva } from './DichiarazioneEstiva'

const { rpc, tabelle } = vi.hoisted(() => ({
  rpc: vi.fn(),
  tabelle: {} as Record<string, unknown[]>,
}))
vi.mock('../supabase', () => {
  const from = (tabella: string) => {
    let dato: unknown = tabelle[tabella]
    const r: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: dato, error: null }).then(ok),
    }
    for (const f of ['select', 'order', 'in', 'eq', 'neq', 'overrideTypes']) r[f] = () => r
    r.maybeSingle = () => {
      dato = (dato as unknown[])[0] ?? null
      return r
    }
    return r
  }
  return { supabase: { rpc, from } }
})

// Giocatori e squadre inventati.
const candidato = (giocatore: number, nome: string, altro: Partial<Candidato> = {}): Candidato => ({
  giocatore,
  nome,
  ruoli: ['DC'],
  serie_a: 'Alfa',
  prezzo: 10,
  contratto_anni: null,
  estivo: false,
  u21: false,
  conferma: 20,
  conferma_no: null,
  fvm_giugno: null,
  fvm_agosto: null,
  ...altro,
})
const CANDIDATI = [
  candidato(1, 'Verdi', { contratto_anni: 3, conferma: null, conferma_no: 'È sotto contratto' }),
  candidato(2, 'Rossi', { prezzo: 55, conferma: 110 }),
  candidato(3, 'Neri', { conferma: null, conferma_no: 'Già confermato nel 2026' }),
  candidato(4, 'Bruni'),
  candidato(5, 'Grigi'),
  candidato(6, 'Gialli', { u21: true, fvm_giugno: 9, fvm_agosto: 12 }),
  candidato(7, 'Celesti', {
    estivo: true,
    conferma: null,
    conferma_no: 'È un acquisto estivo',
  }),
]
const dichiarazione = (altro: object = {}) => ({
  id: 9,
  tipo: 'estiva',
  chi: { nome: 'Marta' },
  squadra: 1,
  stagione: 2090,
  stato: 'bozza',
  obiettivo: null,
  caso: null,
  anni: null,
  inviata_il: null,
  motivo: null,
  giocatori: [],
  ...altro,
})
const scelta = (giocatore: number, come: string, nome = 'Uno') => ({
  giocatore,
  come,
  importo: null,
  dati: { nome },
})

beforeEach(() => {
  // Sul telefono: un passo alla volta.
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  rpc
    .mockReset()
    .mockImplementation((f: string) =>
      Promise.resolve({ data: f === 'dichiarazione_candidati' ? CANDIDATI : 9, error: null }),
    )
  tabelle.stagioni = [
    {
      anno: 2090,
      nome: '2090/91',
      stato: 'preparazione',
      asta_il: '2090-08-28',
      dichiarazioni_al: '2090-08-28T10:00:00Z',
      contratti_al: null,
      clausole_dal: null,
      coppa: null,
    },
  ]
  tabelle.parametri = Object.entries({
    slot_ordinari: 2,
    slot_extra: 2,
    slot_u21_coppa: 1,
    triennali_max: 3,
    biennali_max: 5,
    dirigenza_1: 80,
    dirigenza_2: 55,
    dirigenza_3: 35,
    dirigenza_4: 20,
    dirigenza_5: 10,
    dirigenza_malus_percento: 200,
  }).map(([chiave, valore]) => ({ chiave, valore }))
  tabelle.dichiarazioni = [dichiarazione()]
})
afterEach(cleanup)

const apri = () =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: {
          id: 'm',
          nome: 'Marta',
          squadra: { id: 1, nome: 'Atletico Esempio' },
          triumvirato: false,
          admin: false,
        },
      }}
    >
      <MemoryRouter>
        <DichiarazioneEstiva />
      </MemoryRouter>
    </ContestoSessione>,
  )
const premi = (nome: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nome }))
const chiamate = (f: string) => rpc.mock.calls.filter((c) => c[0] === f).map((c) => c[1])

test('dai contratti in corso all’invio, un passo alla volta', async () => {
  apri()
  await screen.findByText('Passo 1 di 5: contratti')
  expect(screen.getByText('3 ANNI')).toBeTruthy()
  expect(screen.getByText('Restano 3 posti: 1 ordinario e 2 extra.')).toBeTruthy()
  premi('Avanti')
  expect(screen.getByText('Prezzo 55, costa 110')).toBeTruthy()
  expect(screen.getByText('Già confermato nel 2026')).toBeTruthy()
  expect(screen.queryByRole('button', { name: /Neri/ })).toBeNull()
  // Chi è U21 o acquisto estivo non si conferma: ha il suo passo.
  expect(screen.queryByText('Gialli')).toBeNull()
  expect(screen.queryByText('Celesti')).toBeNull()
  premi('Conferma: Rossi')
  premi('Avanti')
  expect(screen.getByText('FVM: giugno 9, agosto 12')).toBeTruthy()
  premi('Mantieni: Gialli')
  premi('Avanti')
  fireEvent.click(screen.getByLabelText(/2° posto: \+55 cr/))
  premi('Avanti')
  expect(screen.getByText('−110 cr')).toBeTruthy()
  expect(screen.getByText('+55 cr')).toBeTruthy()
  expect(screen.getByText(/restituisci 110 cr/)).toBeTruthy()
  premi('Invia al Triumvirato')
  await waitFor(() => expect(chiamate('dichiarazione_invia')).toEqual([{ p_dichiarazione: 9 }]))
  expect(chiamate('dichiarazione_salva').at(-1)).toEqual({
    p_dichiarazione: 9,
    p_obiettivo: 2,
    p_giocatori: [
      { giocatore: 2, come: 'conferma' },
      { giocatore: 6, come: 'u21' },
    ],
  })
})

test('fuori limite si vede subito e non si invia', async () => {
  tabelle.dichiarazioni = [
    dichiarazione({ giocatori: [2, 4, 5].map((n) => scelta(n, 'conferma')) }),
  ]
  apri()
  expect(await screen.findByText('3 conferme, il massimo è 2.')).toBeTruthy()
  for (let i = 0; i < 4; i++) premi('Avanti')
  expect(screen.getByRole('button', { name: 'Invia: prima rientra nei limiti' })).toHaveProperty(
    'disabled',
    true,
  )
})

test('se la rosa è cambiata, chi non c’è più esce dalle scelte', async () => {
  tabelle.dichiarazioni = [
    dichiarazione({ giocatori: [scelta(99, 'conferma', 'Partito'), scelta(2, 'conferma')] }),
  ]
  apri()
  expect(await screen.findByText(/Partito: non sarà più tuo/)).toBeTruthy()
  await waitFor(() =>
    expect(chiamate('dichiarazione_salva').at(-1)).toMatchObject({
      p_giocatori: [{ giocatore: 2, come: 'conferma' }],
    }),
  )
})

test('una respinta mostra il motivo e si può correggere', async () => {
  tabelle.dichiarazioni = [dichiarazione({ stato: 'respinta', motivo: 'Manca un portiere' })]
  apri()
  expect(await screen.findByText('Manca un portiere')).toBeTruthy()
  premi('Modifica')
  await waitFor(() => expect(chiamate('dichiarazione_ritira')).toEqual([{ p_dichiarazione: 9 }]))
})

test('senza un termine fissato non si comincia', async () => {
  tabelle.stagioni = []
  apri()
  expect(await screen.findByText(/Le dichiarazioni non sono aperte/)).toBeTruthy()
})
