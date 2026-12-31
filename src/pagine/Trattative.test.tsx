import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { Approvazioni } from './Approvazioni'
import { Bozza } from './Bozza'
import { DettaglioTrattativa } from './DettaglioTrattativa'
import { Mercato } from './Mercato'
import { NuovaTrattativa } from './NuovaTrattativa'
import { Scadenzario } from './Scadenzario'
import { SessioneMercato } from './SessioneMercato'
import { SchedaGiocatore } from './SchedaGiocatore'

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
    for (const f of ['select', 'order', 'in', 'is', 'not', 'gte', 'overrideTypes']) r[f] = () => r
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
  contratto_anni: null,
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
  condizioni: null,
  controllo_il: null,
  condizioni_chiuse: false,
  da_pagare: false,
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
    dichiarazioni: [],
    squadre: [
      { id: 1, nome: 'Atletico Esempio' },
      { id: 2, nome: 'Real Prova' },
    ],
    utenti: [],
    rose: [
      giocatore(11, 'Verdi', 1),
      giocatore(12, 'Prestato', 1, { squadra: 2, prestito_al: '2090-06-30' }),
      giocatore(13, 'Altrove', 1, { squadra: 3, prestito_al: '2090-06-30' }),
      giocatore(21, 'Neri', 2, { contratto_al: '2090-06-30', contratto_anni: 2, prezzo: 30 }),
    ],
    parametri: [
      { stagione: 2026, chiave: 'rosa_min', valore: 1 },
      { stagione: 2026, chiave: 'rosa_max', valore: 40 },
      { stagione: 2026, chiave: 'portieri_min', valore: 0 },
    ],
    sessioni: [{ id: 1, nome: 'Invernale', dal: '2020-01-01', al: null }],
    trattative: [bozza()],
    trattative_passaggi: [],
    movimenti: [],
    trattative_esiti: [],
    allegati: [],
    prestiti: [],
    contratti: [],
  })
})
afterEach(cleanup)

const apri = (
  indirizzo: string,
  squadra: { id: number; nome: string } | null = { id: 1, nome: 'Atletico Esempio' },
  triumvirato = false,
) =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra, triumvirato, admin: false },
      }}
    >
      <MemoryRouter initialEntries={[indirizzo]}>
        <Routes>
          <Route path="mercato" element={<Mercato />} />
          <Route path="mercato/sessione/:sessione" element={<SessioneMercato />} />
          <Route path="mercato/:trattativa" element={<DettaglioTrattativa />} />
          <Route path="altro/scadenzario" element={<Scadenzario />} />
          <Route path="altro/approvazioni" element={<Approvazioni />} />
          <Route path="mercato/nuova" element={<NuovaTrattativa />} />
          <Route path="mercato/bozza/:bozza" element={<Bozza />} />
          <Route path="rose/giocatore/:giocatore" element={<SchedaGiocatore />} />
        </Routes>
      </MemoryRouter>
    </ContestoSessione>,
  )
const premi = (nome: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nome }))
const chiamate = (f: string) => rpc.mock.calls.filter((c) => c[0] === f).map((c) => c[1])

test('dalla scelta della squadra alla proposta', async () => {
  apri('/mercato/nuova')
  await screen.findByText('Passo 1 di 4: con chi')
  expect(screen.queryByRole('button', { name: 'Atletico Esempio' })).toBeNull()
  premi('Real Prova')
  await screen.findByText('Passo 2 di 4: che cosa si scambia')
  expect(chiamate('trattativa_crea')).toEqual([{ p_altra: 2 }])
  expect(screen.getByRole('button', { name: 'Avanti' })).toHaveProperty('disabled', true)

  premi('Aggiungi un giocatore di Atletico Esempio')
  expect(screen.queryByRole('button', { name: /Altrove/ })).toBeNull()
  premi(/Verdi/)
  premi('Aggiungi un giocatore di Real Prova')
  premi(/Neri/)
  fireEvent.change(screen.getByLabelText('Crediti pagati da Atletico Esempio'), {
    target: { value: '8' },
  })
  premi('Avanti')
  premi('Avanti')
  expect(screen.getByText('Riceve Neri')).toBeTruthy()
  expect(screen.getByText('Riceve Verdi e 8 cr')).toBeTruthy()
  expect(screen.getByText('30 → 50')).toBeTruthy()
  expect(screen.queryByText(/[Bb]udget|sotto zero|da spendere/)).toBeNull()
  expect(screen.getByText('Il contratto di Neri decade')).toBeTruthy()
  expect(screen.getByRole('link', { name: '13.1' }).getAttribute('href')).toBe(
    '/altro/regolamento?punto=13.1',
  )

  premi('Proponi')
  expect(await screen.findByText('Mercato aperto')).toBeTruthy()
  expect(chiamate('trattativa_salva').at(-1)).toMatchObject({
    p_trattativa: 7,
    p_crediti_proponente: 8,
    p_crediti_altra: 0,
    p_effetto_il: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) as string,
    p_giocatori: [
      { giocatore: 11, da: 1, prestito_al: null },
      { giocatore: 21, da: 2, prestito_al: null },
    ],
  })
  expect(rpc.mock.calls.at(-1)![0]).toBe('trattativa_proponi')
})

test('le condizioni sono un testo libero, con il giorno in cui controllarle', async () => {
  tabelle.trattative = [
    bozza({
      giocatori: [{ giocatore: 11, da: 1, prestito_al: null, dati: { nome: 'Verdi' } }],
      effetto_il: '2090-01-07',
    }),
  ]
  apri('/mercato/bozza/7')
  await screen.findByText('Verdi')
  premi('Avanti')
  expect(screen.getByText('Passo 3 di 4: condizioni')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Avanti' })).toHaveProperty('disabled', false)
  fireEvent.change(screen.getByLabelText('Che cosa avete deciso'), {
    target: { value: '3 crediti se fa 30 presenze' },
  })
  expect(screen.getByRole('button', { name: 'Avanti' })).toHaveProperty('disabled', true)
  fireEvent.change(screen.getByLabelText('Quando controllarle'), {
    target: { value: '2090-06-30' },
  })
  premi('Avanti')
  expect(screen.getByText('3 crediti se fa 30 presenze')).toBeTruthy()
  expect(screen.getByText('Da controllare il 30 giugno 2090')).toBeTruthy()
  await waitFor(() =>
    expect(chiamate('trattativa_salva').at(-1)).toMatchObject({
      p_condizioni: '3 crediti se fa 30 presenze',
      p_controllo_il: '2090-06-30',
    }),
  )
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
  expect(await screen.findByText('Mercato aperto')).toBeTruthy()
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
  expect(screen.getByRole('link', { name: '8' }).getAttribute('href')).toBe(
    '/altro/regolamento?punto=8',
  )
  premi('Avanti')
  premi('Avanti')
  expect(screen.getByText('Riacquisto vietato: Neri')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Proponi' })).toHaveProperty('disabled', false)
})

const proposta = (altro: object = {}) =>
  bozza({
    stato: 'proposta',
    sessione: 1,
    effetto_il: '2090-01-07',
    crediti_altra: 12,
    giocatori: [{ giocatore: 11, da: 1, dati: { nome: 'Verdi' } }],
    ...altro,
  })
const PASSAGGI = [
  {
    id: 1,
    trattativa: 7,
    stato: 'proposta',
    quando: '2026-08-12T10:10:00Z',
    utenti: { nome: 'Marta' },
  },
]

test('il mercato elenca le sessioni per anno, con le trattative dentro', async () => {
  tabelle.sessioni = [
    { id: 2, nome: 'Invernale', dal: '2021-01-07', al: null },
    { id: 1, nome: 'Estiva', dal: '2020-07-01', al: '2020-08-28' },
  ]
  tabelle.trattative = [
    bozza({ id: 9 }),
    proposta({ sessione: 1 }),
    proposta({ id: 8, sessione: null, codice: 'X-1', stato: 'approvata' }),
  ]
  apri('/mercato')
  await screen.findByText('Mercato aperto')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    'Le tue bozze',
    '2021',
    '2020',
    'Prima dell’app',
  ])
  expect(screen.getByRole('link', { name: 'Nuova trattativa' })).toBeTruthy()
  expect(screen.getByText('Ancora vuota').closest('a')!.getAttribute('href')).toBe(
    '/mercato/bozza/9',
  )
  expect(screen.getByText('Invernale').closest('a')!.textContent).toContain('nessuna trattativa')
  expect(screen.queryByText('Verdi per 12 cr')).toBeNull()
  fireEvent.click(screen.getByText('Estiva'))
  expect(await screen.findAllByText('Verdi per 12 cr')).toHaveLength(1)
  expect(screen.queryByText('Ancora vuota')).toBeNull()
  fireEvent.click(screen.getByRole('link', { name: 'Mercato' }))
  fireEvent.click(await screen.findByText('Senza sessione'))
  expect(await screen.findByText('Trattative di prima dell’app')).toBeTruthy()
  expect(screen.getByText('Verdi per 12 cr').closest('a')!.getAttribute('href')).toBe('/mercato/8')
})

test('a mercato chiuso non si comincia una trattativa', async () => {
  tabelle.sessioni = [{ id: 1, nome: 'Estiva', dal: '2020-07-01', al: '2020-08-28' }]
  apri('/mercato')
  expect(await screen.findByText('Mercato chiuso')).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Nuova trattativa' })).toBeNull()
  cleanup()
  apri('/mercato/nuova')
  expect(await screen.findByText('Mercato chiuso')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Real Prova' })).toBeNull()
})

test('i filtri di una sessione si sommano e si ritrovano tornando dal dettaglio', async () => {
  tabelle.trattative = [
    proposta(),
    proposta({
      id: 8,
      stato: 'annullata',
      giocatori: [{ giocatore: 21, da: 2, dati: { nome: 'Neri' } }],
    }),
  ]
  apri('/mercato/sessione/1')
  await screen.findByText('Verdi per 12 cr')
  expect(screen.getByRole('option', { name: 'La mia squadra' })).toBeTruthy()
  const scegli = (nome: string, valore: string) =>
    fireEvent.change(screen.getByLabelText(nome), { target: { value: valore } })
  scegli('Squadra', '1')
  scegli('Stato', 'proposta')
  expect(screen.queryByText(/Neri/)).toBeNull()
  fireEvent.click(screen.getByText('Verdi per 12 cr'))
  await screen.findByText('Percorso')
  fireEvent.click(screen.getByRole('link', { name: 'Invernale' }))
  expect(await screen.findByLabelText('Stato')).toHaveProperty('value', 'proposta')
  scegli('Stato', 'respinta')
  expect(screen.getByText('Nessuna trattativa con questi filtri.')).toBeTruthy()
})

test('il dettaglio mostra accordo e percorso, e chi ha proposto può ritirare', async () => {
  tabelle.trattative = [proposta()]
  tabelle.trattative_passaggi = PASSAGGI
  apri('/mercato/7')
  expect(await screen.findByText('Proposta da Marta')).toBeTruthy()
  expect(screen.getByText(/12 agosto.*12:10/)).toBeTruthy()
  expect(screen.getByText('7 gennaio 2090')).toBeTruthy()
  expect(screen.getByText('12 cr')).toBeTruthy()
  premi('Ritira')
  expect(chiamate('trattativa_ritira')).toEqual([])
  tabelle.trattative = [proposta({ stato: 'annullata' })]
  premi('Sì, ritira')
  expect(await screen.findByText('annullata')).toBeTruthy()
  expect(chiamate('trattativa_ritira')).toEqual([{ p_trattativa: 7, p_correggi: false }])
  expect(screen.queryByRole('button', { name: 'Ritira' })).toBeNull()
})

test('modificare una proposta porta alla bozza nuova; gli altri non hanno pulsanti', async () => {
  tabelle.trattative = [proposta(), bozza({ id: 9 })]
  tabelle.trattative_passaggi = PASSAGGI
  apri('/mercato/7', { id: 2, nome: 'Real Prova' })
  await screen.findByText('Proposta da Marta')
  expect(screen.queryByRole('button', { name: 'Modifica' })).toBeNull()
  cleanup()
  rpc.mockResolvedValue({ data: 9, error: null })
  apri('/mercato/7')
  await screen.findByText('Proposta da Marta')
  premi('Modifica')
  premi('Sì, modifica')
  expect(await screen.findByText('Passo 2 di 4: che cosa si scambia')).toBeTruthy()
  expect(chiamate('trattativa_ritira')).toEqual([{ p_trattativa: 7, p_correggi: true }])
})

const TERZA = { id: 3, nome: 'Sporting Inventato' }

test('il Triumvirato approva dalla coda, solo dopo WhatsApp', async () => {
  tabelle.trattative = [proposta()]
  tabelle.trattative_passaggi = PASSAGGI
  apri('/altro/approvazioni', TERZA, true)
  fireEvent.click(await screen.findByText('Verdi per 12 cr'))
  expect(await screen.findByText('Riceve 12 cr')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Approva' })).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByLabelText(/Ufficializzata su WhatsApp/))
  premi('Approva')
  await waitFor(() =>
    expect(chiamate('trattativa_approva')).toEqual([{ p_trattativa: 7, p_ufficiale: true }]),
  )
})

test('se nel frattempo i dati cambiano, prima di approvare si rilegge', async () => {
  tabelle.trattative = [proposta()]
  apri('/mercato/7', TERZA, true)
  fireEvent.click(await screen.findByLabelText(/Ufficializzata su WhatsApp/))
  tabelle.rose = [giocatore(11, 'Verdi', 1, { prezzo: 25 })]
  premi('Approva')
  expect(await screen.findByText(/Le rose sono cambiate/)).toBeTruthy()
  expect(chiamate('trattativa_approva')).toEqual([])
  expect(await screen.findByText('25 → 0')).toBeTruthy()
  expect(screen.getByLabelText(/Ufficializzata su WhatsApp/)).toHaveProperty('checked', false)
})

test('per respingere serve un motivo, e la propria squadra la decide un altro', async () => {
  tabelle.trattative = [proposta()]
  apri('/mercato/7', TERZA, true)
  await screen.findByLabelText(/Ufficializzata/)
  premi('Respingi')
  expect(screen.getByRole('button', { name: 'Sì, respingi' })).toHaveProperty('disabled', true)
  fireEvent.change(screen.getByLabelText('Perché la respingi?'), { target: { value: 'Errata' } })
  premi('Sì, respingi')
  await waitFor(() =>
    expect(chiamate('trattativa_respingi')).toEqual([{ p_trattativa: 7, p_motivo: 'Errata' }]),
  )
  cleanup()
  apri('/altro/approvazioni', { id: 2, nome: 'Real Prova' }, true)
  fireEvent.click(await screen.findByText('È della tua squadra: serve un altro membro'))
  expect(await screen.findByText('Non puoi deciderla tu')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Approva' })).toBeNull()
})

test('chi non è più della squadra che cede ferma l’approvazione', async () => {
  tabelle.trattative = [
    proposta({ giocatori: [{ giocatore: 13, da: 1, dati: { nome: 'Altrove' } }] }),
  ]
  apri('/mercato/7', TERZA, true)
  fireEvent.click(await screen.findByLabelText(/Ufficializzata/))
  expect(screen.getByText('Non si può più approvare')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Approva' })).toHaveProperty('disabled', true)
})

test('uno scambio alla pari di prima dell’app si corregge', async () => {
  tabelle.trattative = [
    proposta({
      stato: 'approvata',
      codice: 'X-01',
      sessione: null,
      effetto_il: null,
      crediti_altra: 0,
    }),
  ]
  apri('/mercato/7', TERZA, true)
  expect(await screen.findByText('effettiva')).toBeTruthy()
  expect(screen.getByText('Nessuno: scambio alla pari.')).toBeTruthy()
  premi('Correggi crediti')
  fireEvent.change(screen.getByLabelText('Chi paga'), { target: { value: '2' } })
  fireEvent.change(screen.getByLabelText('Crediti giusti'), { target: { value: '15' } })
  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Mancavano' } })
  premi('Correggi')
  await waitFor(() =>
    expect(chiamate('trattativa_correggi_crediti')).toEqual([
      { p_trattativa: 7, p_crediti_proponente: 0, p_crediti_altra: 15, p_motivo: 'Mancavano' },
    ]),
  )
  cleanup()
  apri('/mercato/7')
  await screen.findByText('effettiva')
  expect(screen.queryByRole('button', { name: 'Correggi crediti' })).toBeNull()
})

test('in prestito si sposta il giocatore ma non il suo valore', async () => {
  tabelle.trattative = [
    bozza({
      giocatori: [{ giocatore: 11, da: 1, prestito_al: null, dati: { nome: 'Verdi' } }],
      effetto_il: '2090-01-07',
    }),
  ]
  apri('/mercato/bozza/7')
  await screen.findByText('Verdi')
  fireEvent.change(screen.getByLabelText('Come passa Verdi'), { target: { value: 'prestito' } })
  expect(screen.getByLabelText('Fine del prestito di Verdi')).toHaveProperty('value', '2090-06-30')
  premi('Avanti')
  premi('Avanti')
  expect(screen.getByText('Riceve Verdi in prestito')).toBeTruthy()
  // Atletico Esempio: un giocatore in meno in rosa, stesso valore.
  expect(screen.getByText('1 → 0')).toBeTruthy()
  expect(screen.getAllByText('30 → 30')).toHaveLength(2)
  await waitFor(() =>
    expect(chiamate('trattativa_salva').at(-1)).toMatchObject({
      p_giocatori: [{ giocatore: 11, da: 1, prestito_al: '2090-06-30' }],
    }),
  )
})

test('chi lo ha in prestito lo può comprare: la rosa resta uguale, il valore passa', async () => {
  apri('/mercato/bozza/7')
  await screen.findByText('Atletico Esempio cede')
  premi('Aggiungi un giocatore di Atletico Esempio')
  premi(/Prestato/)
  premi('Avanti')
  premi('Avanti')
  expect(screen.getByText('Riceve Prestato')).toBeTruthy()
  expect(screen.getByText('1 → 1')).toBeTruthy()
  expect(screen.getByText('2 → 2')).toBeTruthy()
  expect(screen.getByText('30 → 20')).toBeTruthy()
  expect(screen.getByText('30 → 40')).toBeTruthy()
})

test('il Triumvirato interrompe un prestito con il rimborso o con un sostituto', async () => {
  Object.assign(tabelle, {
    giocatori: [{ id: 12, nome: 'Prestato', ruoli: ['DC'], serie_a: null, nato_il: null }],
    costi: [],
    fvm: [],
    tesseramenti: [],
    prestiti: [
      {
        id: 30,
        trattative: {
          proponente: 1,
          crediti_proponente: 0,
          crediti_altra: 9,
          trattative_giocatori: [{ giocatore: 12 }],
        },
      },
    ],
    parametri: [
      ...(tabelle.parametri as object[]),
      { stagione: 2026, chiave: 'prestito_interrotto_percento', valore: 50 },
    ],
  })
  apri('/rose/giocatore/12', TERZA)
  await screen.findByText('In prestito a Real Prova')
  expect(screen.queryByRole('button', { name: 'Interrompi il prestito' })).toBeNull()
  cleanup()
  apri('/rose/giocatore/12', TERZA, true)
  fireEvent.click(await screen.findByRole('button', { name: 'Interrompi il prestito' }))
  expect(await screen.findByText('Atletico Esempio restituisce 5 cr a Real Prova.')).toBeTruthy()
  premi('Interrompi')
  await waitFor(() =>
    expect(chiamate('prestito_interrompi')).toMatchObject([
      { p_prestito: 30, p_costo: 9, p_sostituto: null },
    ]),
  )
  expect(await screen.findByText('Prestito interrotto')).toBeTruthy()
  cleanup()
  apri('/rose/giocatore/12', TERZA, true)
  fireEvent.click(await screen.findByRole('button', { name: 'Interrompi il prestito' }))
  await screen.findByText('Atletico Esempio restituisce 5 cr a Real Prova.')
  fireEvent.change(screen.getByLabelText('Che cosa ha scelto Real Prova'), {
    target: { value: 'sostituto' },
  })
  fireEvent.change(screen.getByLabelText('Sostituto'), { target: { value: '11' } })
  premi('Interrompi')
  await waitFor(() =>
    expect(chiamate('prestito_interrompi').at(-1)).toMatchObject({
      p_costo: null,
      p_sostituto: 11,
    }),
  )
})

const conCondizioni = (altro: object = {}) =>
  proposta({
    stato: 'approvata',
    effetto_il: '2026-08-28',
    condizioni: '3 crediti se fa 30 presenze',
    controllo_il: '2026-09-30',
    ...altro,
  })

test('lo scadenzario mette in cima le condizioni passate e filtra per squadra e tipo', async () => {
  tabelle.trattative = [conCondizioni()]
  tabelle.prestiti = [
    {
      al: '2090-06-30',
      squadra: 2,
      tesseramenti: { squadra: 1, giocatori: { id: 12, nome: 'Prestato' } },
    },
  ]
  tabelle.contratti = [
    { al: '2091-06-30', tesseramenti: { squadra: 2, giocatori: { id: 21, nome: 'Neri' } } },
  ]
  apri('/altro/scadenzario')
  await screen.findByText('Da controllare')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    'Da controllare',
    'Giugno 2090',
    'Giugno 2091',
  ])
  expect(screen.getByText('Torna da Real Prova a Atletico Esempio')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Squadra'), { target: { value: '1' } })
  expect(screen.queryByText('Neri')).toBeNull()
  fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'contratto' } })
  expect(screen.getByText('Nessuna scadenza con questi filtri.')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'condizioni' } })
  fireEvent.click(screen.getByText('Verdi per 12 cr'))
  expect(await screen.findByText('Da controllare il 30 settembre 2026')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Risolvi' })).toBeNull()
  expect(screen.getByText('Se ne occupa il Triumvirato.')).toBeTruthy()
})

test('lo scadenzario ricorda i crediti già decisi, in una riga per le due squadre', async () => {
  const movimento = (squadra: number, importo: number, operazione: string | null) => ({
    squadra,
    data: '2090-01-01',
    descrizione: operazione ? 'Verdi, condizioni maturate' : 'Premio',
    importo,
    operazione,
  })
  tabelle.trattative = [conCondizioni({ condizioni_chiuse: true, codice: 'X-1' })]
  tabelle.movimenti = [movimento(1, 1200, 'X-1'), movimento(2, -1200, 'X-1'), movimento(2, 3, null)]
  apri('/altro/scadenzario')
  const riga = (await screen.findByText('Verdi, condizioni maturate')).closest('a')!
  expect(riga.textContent).toContain('Crediti, 1 gennaio 2090')
  expect(riga.textContent).toContain('Real Prova paga 1200 cr a Atletico Esempio')
  expect(riga.getAttribute('href')).toBe('/mercato/7')
  const premio = screen.getByText('Real Prova riceve 3 cr').closest('a')!
  expect(premio.getAttribute('href')).toBe('/rose/2')
})

const esito = (altro: object = {}) => ({
  id: 4,
  testo: 'Condizione risolta: 30 presenze',
  paga: 2,
  importo: 3,
  ricontrolla_il: null,
  pagato_il: null,
  sostituito: false,
  quando: '2026-10-01T10:00:00Z',
  utenti: { nome: 'Elio' },
  ...altro,
})
const scrivi = (campo: string, value: string) =>
  fireEvent.change(screen.getByLabelText(campo), { target: { value } })

test('una condizione risolta con dei crediti resta da pagare, poi si segna come pagata', async () => {
  tabelle.trattative = [conCondizioni()]
  apri('/mercato/7', TERZA, true)
  fireEvent.click(await screen.findByRole('button', { name: 'Risolvi' }))
  scrivi('Dettagli (facoltativi)', '30 presenze')
  expect(screen.queryByLabelText('Crediti')).toBeNull()
  scrivi('Chi paga', '2')
  scrivi('Crediti', '3')
  scrivi('C’è altro da controllare in questa trattativa?', 'chiudi')
  tabelle.trattative = [conCondizioni({ condizioni_chiuse: true, da_pagare: true })]
  tabelle.trattative_esiti = [esito()]
  premi('Registra')
  expect(await screen.findByText('da pagare')).toBeTruthy()
  expect(screen.getByText('Real Prova paga 3 cr, da pagare')).toBeTruthy()
  expect(chiamate('condizioni_esito')).toEqual([
    {
      p_trattativa: 7,
      p_testo: 'Condizione risolta: 30 presenze',
      p_paga: 2,
      p_importo: 3,
      p_ricontrolla_il: null,
      p_corregge: false,
    },
  ])
  premi('Pagata')
  expect(chiamate('condizioni_pagata')).toEqual([])
  tabelle.trattative = [conCondizioni({ condizioni_chiuse: true })]
  tabelle.trattative_esiti = [esito({ pagato_il: '2026-10-02' })]
  premi('Sì, pagata su Leghe')
  expect(await screen.findByText('effettiva')).toBeTruthy()
  expect(screen.getByText('Real Prova paga 3 cr, pagati il 2 ottobre 2026')).toBeTruthy()
  expect(chiamate('condizioni_pagata')).toEqual([{ p_esito: 4 }])
})

test('una condizione si rimanda scegliendo solo il giorno', async () => {
  tabelle.trattative = [conCondizioni()]
  apri('/mercato/7', TERZA, true)
  fireEvent.click(await screen.findByRole('button', { name: 'Rimanda' }))
  expect(screen.queryByLabelText('Chi paga')).toBeNull()
  scrivi('Prossimo controllo', '2090-01-31')
  premi('Registra')
  await waitFor(() =>
    expect(chiamate('condizioni_esito')).toMatchObject([
      { p_testo: 'Controllo rimandato', p_importo: null, p_ricontrolla_il: '2090-01-31' },
    ]),
  )
})

test('un esito da pagare si corregge, e quello nuovo prende il suo posto', async () => {
  tabelle.trattative = [conCondizioni({ condizioni_chiuse: true, da_pagare: true })]
  tabelle.trattative_esiti = [esito()]
  apri('/mercato/7', TERZA, true)
  fireEvent.click(await screen.findByRole('button', { name: 'Correggi l’esito' }))
  expect(screen.getByText('Prende il posto dell’ultimo esito.')).toBeTruthy()
  scrivi('C’è altro da controllare in questa trattativa?', 'chiudi')
  premi('Registra')
  await waitFor(() =>
    expect(chiamate('condizioni_esito')).toMatchObject([
      { p_testo: 'Esito corretto', p_paga: null, p_corregge: true },
    ]),
  )
})

test('chi è nel Triumvirato non decide per la propria squadra, e sa perché', async () => {
  tabelle.trattative = [conCondizioni({ da_pagare: true })]
  tabelle.trattative_esiti = [esito()]
  apri('/mercato/7', undefined, true)
  expect(await screen.findByText(/se ne occupa un altro membro del Triumvirato/)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Risolvi' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Pagata' })).toBeNull()
})

test('lo scadenzario mette per primi i pagamenti in attesa', async () => {
  tabelle.trattative = [conCondizioni()]
  tabelle.trattative_esiti = [{ ...esito(), trattative: conCondizioni() }]
  apri('/altro/scadenzario', TERZA, true)
  const riga = (await screen.findByText('Real Prova paga 3 cr a Atletico Esempio')).closest('a')!
  expect(riga.getAttribute('href')).toBe('/mercato/7')
  expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
    'Da pagare',
    'Da controllare',
  ])
})

test('un allegato lo aprono tutti, ma lo aggiunge chi è coinvolto e lo toglie chi l’ha messo', async () => {
  tabelle.trattative = [bozza({ stato: 'proposta', effetto_il: '2026-09-01', sessione: 1 })]
  tabelle.allegati = [
    { id: 4, autore: 'e', quando: '2026-09-01T10:00:00Z', utenti: { nome: 'Elio' } },
    { id: 5, autore: 'm', quando: '2026-09-01T11:00:00Z', utenti: { nome: 'Marta' } },
  ]
  rpc.mockImplementation((f: string) =>
    Promise.resolve({ data: f === 'allegato_leggi' ? '/9j/AAAA' : null, error: null }),
  )
  apri('/mercato/7', { id: 3, nome: 'Altra Squadra' })
  fireEvent.click(await screen.findByRole('button', { name: 'Apri immagine 1' }))
  const immagine = await screen.findByRole<HTMLImageElement>('img', { name: /allegata da Elio/ })
  expect(immagine.src).toBe('data:image/jpeg;base64,/9j/AAAA')
  expect(screen.queryByRole('button', { name: 'Elimina' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Aggiungi un’immagine' })).toBeNull()
  cleanup()

  apri('/mercato/7')
  expect(await screen.findByRole('button', { name: 'Aggiungi un’immagine' })).toBeTruthy()
  premi('Apri immagine 2')
  fireEvent.click(await screen.findByRole('button', { name: 'Elimina' }))
  premi('Sì, elimina')
  await waitFor(() => expect(chiamate('allegato_elimina')).toEqual([{ p_allegato: 5 }]))
})
