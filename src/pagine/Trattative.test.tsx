import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { Bozza } from './Bozza'
import { Mercato } from './Mercato'
import { NuovaTrattativa } from './NuovaTrattativa'

const { rpc, tabelle } = vi.hoisted(() => ({
  rpc: vi.fn(),
  tabelle: {} as Record<string, unknown>,
}))
vi.mock('../supabase', () => {
  const from = (tabella: string) => {
    let dato = tabelle[tabella]
    const r: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: dato, error: null }).then(ok),
    }
    for (const f of ['select', 'order', 'in', 'gte', 'overrideTypes']) r[f] = () => r
    // Filtra solo sulle colonne presenti nei dati di prova.
    r.eq = (colonna: string, valore: unknown) => {
      dato = (dato as Record<string, unknown>[]).filter(
        (x) => !(colonna in x) || x[colonna] === valore,
      )
      return r
    }
    r.limit = () => {
      dato = []
      return r
    }
    r.single = r.maybeSingle = () => {
      dato = (dato as unknown[])[0] ?? null
      return r
    }
    return r
  }
  return { supabase: { rpc, from } }
})

// Giocatori e squadre inventati.
const giocatore = (id: number, nome: string, squadra: number, altro: object = {}) => ({
  giocatore: id,
  nome,
  reparto: 'D',
  ruoli: ['DC'],
  serie_a: 'Alfa',
  proprietaria: squadra,
  squadra,
  prezzo: 10,
  prestito_al: null,
  contratto_al: null,
  fvm: 12,
  u21: false,
  ...altro,
})
const bozza = (altro: object = {}) => ({
  id: 7,
  proponente: 1,
  altra: 2,
  crediti_proponente: 0,
  crediti_altra: 0,
  effetto_il: null,
  stato: 'bozza',
  sessione: null,
  giocatori: [],
  ...altro,
})

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  rpc
    .mockReset()
    .mockImplementation((f: string) =>
      Promise.resolve({ data: f === 'trattativa_crea' ? 7 : null, error: null }),
    )
  Object.assign(tabelle, {
    stagioni: [{ anno: 2026 }],
    squadre: [
      { id: 1, nome: 'Atletico Esempio' },
      { id: 2, nome: 'Real Prova' },
    ],
    utenti: [],
    rose: [
      giocatore(11, 'Verdi', 1),
      giocatore(12, 'Prestato', 1, { squadra: 2, prestito_al: '2090-06-30' }),
      giocatore(21, 'Neri', 2, { contratto_al: '2090-06-30', prezzo: 30 }),
    ],
    budget: [{ squadra: 1, voce: 'gol', attuale: 5, previsto: 5 }],
    parametri: [
      { stagione: 2026, chiave: 'rosa_min', valore: 1 },
      { stagione: 2026, chiave: 'rosa_max', valore: 40 },
      { stagione: 2026, chiave: 'portieri_min', valore: 0 },
    ],
    sessioni: [{ id: 1, nome: 'Invernale', dal: '2020-01-01', al: null }],
    trattative: [bozza()],
  })
})
afterEach(cleanup)

const apri = (
  indirizzo: string,
  squadra: { id: number; nome: string } | null = { id: 1, nome: 'Atletico Esempio' },
) =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra, triumvirato: false, admin: false },
      }}
    >
      <MemoryRouter initialEntries={[indirizzo]}>
        <Routes>
          <Route path="mercato" element={<Mercato />} />
          <Route path="mercato/nuova" element={<NuovaTrattativa />} />
          <Route path="mercato/bozza/:bozza" element={<Bozza />} />
        </Routes>
      </MemoryRouter>
    </ContestoSessione>,
  )
const premi = (nome: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nome }))
const chiamate = (f: string) => rpc.mock.calls.filter((c) => c[0] === f).map((c) => c[1])

test('dalla scelta della squadra alla proposta', async () => {
  apri('/mercato/nuova')
  await screen.findByText('Passo 1 di 3: con chi')
  expect(screen.queryByRole('button', { name: 'Atletico Esempio' })).toBeNull()
  premi('Real Prova')
  await screen.findByText('Passo 2 di 3: che cosa si scambia')
  expect(chiamate('trattativa_crea')).toEqual([{ p_altra: 2 }])
  expect(screen.getByRole('button', { name: 'Avanti' })).toHaveProperty('disabled', true)

  premi('Aggiungi un giocatore di Atletico Esempio')
  expect(screen.queryByRole('button', { name: /Prestato/ })).toBeNull()
  premi(/Verdi/)
  premi('Aggiungi un giocatore di Real Prova')
  premi(/Neri/)
  fireEvent.change(screen.getByLabelText('Crediti pagati da Atletico Esempio'), {
    target: { value: '8' },
  })
  premi('Avanti')
  expect(screen.getByText('Riceve Neri')).toBeTruthy()
  expect(screen.getByText('Riceve Verdi e 8 cr')).toBeTruthy()
  expect(screen.getByText('5 → −3')).toBeTruthy()
  expect(screen.getByText('Dopo lo scambio mancano 3 crediti.')).toBeTruthy()
  expect(screen.getByText('Il contratto di Neri decade')).toBeTruthy()
  expect(screen.getByText('Regolamento, punti 11 e 17')).toBeTruthy()
  expect(screen.getByText('Regolamento, punto 13.1')).toBeTruthy()

  premi('Proponi')
  expect(await screen.findByText('Mercato aperto')).toBeTruthy()
  expect(chiamate('trattativa_salva').at(-1)).toMatchObject({
    p_trattativa: 7,
    p_crediti_proponente: 8,
    p_crediti_altra: 0,
    p_effetto_il: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) as string,
    p_giocatori: [
      { giocatore: 11, da: 1 },
      { giocatore: 21, da: 2 },
    ],
  })
  expect(rpc.mock.calls.at(-1)![0]).toBe('trattativa_proponi')
})

test('la bozza si salva da sola, e se non riesce lo dice', async () => {
  rpc.mockImplementation((f: string) =>
    Promise.resolve(
      f === 'trattativa_salva'
        ? { data: null, error: { code: 'P0001', message: 'Questa bozza non esiste più' } }
        : { data: null, error: null },
    ),
  )
  apri('/mercato/bozza/7')
  await screen.findByText('Atletico Esempio cede')
  expect(await screen.findByText('Bozza non salvata')).toBeTruthy()
  rpc.mockResolvedValue({ data: null, error: null })
  premi('Riprova')
  await waitFor(() => expect(screen.queryByText('Bozza non salvata')).toBeNull())
})

test('a mercato chiuso si arriva al riepilogo ma non si propone', async () => {
  tabelle.sessioni = []
  tabelle.trattative = [bozza({ giocatori: [{ giocatore: 11, da: 1, dati: { nome: 'Verdi' } }] })]
  apri('/mercato/bozza/7')
  await screen.findByText('Verdi')
  premi('Avanti')
  expect(screen.getByText('Mercato chiuso')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Proponi' })).toHaveProperty('disabled', true)
})

test('chi ha cambiato squadra nel frattempo va tolto prima di andare avanti', async () => {
  tabelle.trattative = [
    bozza({
      giocatori: [
        { giocatore: 11, da: 1, dati: { nome: 'Verdi' } },
        { giocatore: 99, da: 2, dati: { nome: 'Partito' } },
      ],
    }),
  ]
  apri('/mercato/bozza/7')
  expect(await screen.findByText('Partito non si può più scambiare')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Avanti' })).toHaveProperty('disabled', true)
  fireEvent.click(screen.getAllByRole('button', { name: 'Togli' })[0]!)
  expect(screen.getByRole('button', { name: 'Avanti' })).toHaveProperty('disabled', false)
})

test('una bozza si elimina dopo la conferma', async () => {
  apri('/mercato/bozza/7')
  await screen.findByText('Atletico Esempio cede')
  premi('Elimina bozza')
  expect(chiamate('trattativa_elimina_bozza')).toEqual([])
  premi('Sì, elimina la bozza')
  expect(await screen.findByText('Mercato aperto')).toBeTruthy()
  expect(chiamate('trattativa_elimina_bozza')).toEqual([{ p_trattativa: 7 }])
})

test('una proposta non si riapre, e chi non ha una squadra non tratta', async () => {
  tabelle.trattative = [bozza({ stato: 'proposta' })]
  apri('/mercato/bozza/7')
  expect(await screen.findByText('Questa trattativa è già stata proposta.')).toBeTruthy()
  cleanup()
  apri('/mercato', null)
  expect(await screen.findByText('proposta')).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Nuova trattativa' })).toBeNull()
})

test('un riacquisto vietato si vede subito, senza bloccare', async () => {
  tabelle.sessioni = [{ id: 1, nome: 'Estiva', dal: '2020-07-01', al: null }]
  tabelle.trattative = [
    bozza({ giocatori: [{ giocatore: 21, da: 2, dati: { nome: 'Neri' } }] }),
    bozza({
      id: 3,
      stato: 'approvata',
      sessione: 1,
      giocatori: [{ giocatore: 21, da: 1, dati: { nome: 'Neri' } }],
    }),
  ]
  apri('/mercato/bozza/7')
  expect(await screen.findByText('Riacquisto vietato: Neri')).toBeTruthy()
  expect(screen.getByText('Regolamento, punto 8')).toBeTruthy()
  premi('Avanti')
  expect(screen.getByText('Riacquisto vietato: Neri')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Proponi' })).toHaveProperty('disabled', false)
})
