import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { Approvazioni } from './Approvazioni'
import { Bozza } from './Bozza'
import { DettaglioTrattativa } from './DettaglioTrattativa'
import { Mercato } from './Mercato'
import { NuovaTrattativa } from './NuovaTrattativa'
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
  condizioni: [],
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
    trattative_passaggi: [],
    movimenti: [],
    diritti: [],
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
          <Route path="mercato/:trattativa" element={<DettaglioTrattativa />} />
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
  expect(screen.queryByRole('button', { name: /Prestato/ })).toBeNull()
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
      { giocatore: 11, da: 1, prestito_al: null },
      { giocatore: 21, da: 2, prestito_al: null },
    ],
  })
  expect(rpc.mock.calls.at(-1)![0]).toBe('trattativa_proponi')
})

test('una condizione si aggiunge, si salva e si toglie', async () => {
  tabelle.trattative = [
    bozza({
      giocatori: [{ giocatore: 11, da: 1, dati: { nome: 'Verdi' } }],
      effetto_il: '2090-01-07',
    }),
  ]
  apri('/mercato/bozza/7')
  await screen.findByText('Verdi')
  premi('Avanti')
  expect(screen.getByText('Passo 3 di 4: condizioni')).toBeTruthy()
  premi('Aggiungi una condizione')
  const scrivi = (campo: string, value: string) =>
    fireEvent.change(screen.getByLabelText(campo), { target: { value } })
  scrivi('Tipo', 'evento')
  scrivi('Chi paga', '2')
  scrivi('Crediti ogni volta', '1')
  scrivi('Massimo in tutto', '11')
  scrivi('Per ogni', 'presenza')
  // Scadenza e giocatore sono già proposti.
  premi('Aggiungi')
  expect(screen.getByText('1 cr per ogni presenza, massimo 11')).toBeTruthy()
  expect(screen.getByText('Verdi, entro il 30 giugno 2090, paga Real Prova')).toBeTruthy()
  await waitFor(() =>
    expect(chiamate('trattativa_salva').at(-1)).toMatchObject({
      p_condizioni: [
        {
          tipo: 'evento',
          giocatore: 11,
          paga: 2,
          importo: 1,
          massimo: 11,
          scadenza: '2090-06-30',
          testo: 'presenza',
        },
      ],
    }),
  )
  premi('Avanti')
  expect(screen.getByText('1 cr per ogni presenza, massimo 11')).toBeTruthy()
  premi('Indietro')
  premi('Togli 1 cr per ogni presenza, massimo 11')
  expect(screen.getByText('Nessuna: l’accordo finisce qui.')).toBeTruthy()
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
  expect(await screen.findByText('proposta', { selector: 'span' })).toBeTruthy()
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

test('i filtri del mercato si sommano e si ritrovano tornando dal dettaglio', async () => {
  tabelle.trattative = [
    proposta(),
    proposta({
      id: 8,
      stato: 'annullata',
      giocatori: [{ giocatore: 21, da: 2, dati: { nome: 'Neri' } }],
    }),
  ]
  apri('/mercato')
  await screen.findByText('Verdi per 12 cr')
  expect(screen.getByRole('option', { name: 'La mia squadra' })).toBeTruthy()
  const scegli = (nome: string, valore: string) =>
    fireEvent.change(screen.getByLabelText(nome), { target: { value: valore } })
  scegli('Squadra', '1')
  scegli('Stato', 'proposta')
  expect(screen.queryByText(/Neri/)).toBeNull()
  fireEvent.click(screen.getByText('Verdi per 12 cr'))
  await screen.findByText('Percorso')
  fireEvent.click(screen.getByRole('link', { name: 'Mercato' }))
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
  tabelle.budget = [{ squadra: 2, voce: 'gol', attuale: 40, previsto: 40 }]
  premi('Approva')
  expect(await screen.findByText(/Rose o crediti sono cambiati/)).toBeTruthy()
  expect(chiamate('trattativa_approva')).toEqual([])
  expect(await screen.findByText('40 → 28')).toBeTruthy()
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
    proposta({ giocatori: [{ giocatore: 12, da: 1, dati: { nome: 'Prestato' } }] }),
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

test('un prestito con riscatto: il diritto segue il giocatore e il suo valore non si sposta', async () => {
  tabelle.trattative = [
    bozza({
      giocatori: [{ giocatore: 11, da: 1, prestito_al: null, dati: { nome: 'Verdi' } }],
      effetto_il: '2090-01-07',
    }),
  ]
  apri('/mercato/bozza/7')
  const scrivi = (campo: string, value: string) =>
    fireEvent.change(screen.getByLabelText(campo), { target: { value } })
  await screen.findByText('Verdi')
  scrivi('Come passa Verdi', 'prestito')
  expect(screen.getByLabelText('Fine del prestito di Verdi')).toHaveProperty('value', '2090-06-30')
  premi('Avanti')
  premi('Aggiungi una condizione')
  expect(screen.queryByRole('option', { name: 'Recompra' })).toBeNull()
  scrivi('Tipo', 'riscatto')
  expect(screen.getByText('Lo esercita e lo paga Real Prova.')).toBeTruthy()
  scrivi('Crediti', '20')
  premi('Aggiungi')
  expect(screen.getByText('Diritto di riscatto a 20 cr')).toBeTruthy()
  expect(screen.getByText('Verdi, entro il 30 giugno 2090, spetta a Real Prova')).toBeTruthy()
  premi('Avanti')
  expect(screen.getByText('Riceve Verdi in prestito')).toBeTruthy()
  // Atletico Esempio: un giocatore in meno in rosa, stesso valore.
  expect(screen.getAllByText('1 → 0')).toHaveLength(1)
  expect(screen.getByText('20 → 20')).toBeTruthy()
  await waitFor(() =>
    expect(chiamate('trattativa_salva').at(-1)).toMatchObject({
      p_giocatori: [{ giocatore: 11, da: 1, prestito_al: '2090-06-30' }],
      p_condizioni: [
        { tipo: 'riscatto', giocatore: 11, paga: 2, importo: 20, scadenza: '2090-06-30' },
      ],
    }),
  )
  premi('Indietro')
  premi('Indietro')
  scrivi('Come passa Verdi', 'definitivo')
  premi('Avanti')
  expect(screen.getByText('Nessuna: l’accordo finisce qui.')).toBeTruthy()
})

const recompra = (altro: object = {}) => ({
  id: 4,
  trattativa: 7,
  giocatore: 11,
  tipo: 'recompra',
  titolare: 1,
  cedente: 1,
  ricevente: 2,
  entro: '2090-08-21',
  terzo: null,
  terzo_entro: null,
  esercitata_il: null,
  registrato: false,
  stato: 'aperto',
  ...altro,
})

test('una recompra la esercita solo chi ce l’ha, dopo una conferma', async () => {
  const condizione = { id: 4, tipo: 'recompra', giocatore: 11, paga: 1, importo: 15 }
  tabelle.trattative = [
    proposta({ stato: 'approvata', effetto_il: '2026-01-07', condizioni: [condizione] }),
  ]
  tabelle.diritti = [recompra()]
  apri('/mercato/7', { id: 2, nome: 'Real Prova' })
  await screen.findByText('Recompra a 15 cr')
  expect(screen.queryByRole('button', { name: 'Esercita' })).toBeNull()
  cleanup()
  apri('/mercato/7')
  await screen.findByText('Verdi, entro il 21 agosto 2090, spetta a Atletico Esempio')
  premi('Esercita')
  expect(screen.getByText(/Atletico Esempio paga 15 cr a Real Prova e Verdi/)).toBeTruthy()
  expect(chiamate('diritto_esercita')).toEqual([])
  tabelle.diritti = [recompra({ stato: 'esercitato', esercitata_il: '2027-07-02' })]
  premi('Sì, esercita')
  expect(await screen.findByText(/aspetta la data dell’asta principale/)).toBeTruthy()
  expect(chiamate('diritto_esercita')).toEqual([{ p_diritto: 4 }])
})

test('chi ha la recompra risponde alla trattativa di un terzo', async () => {
  tabelle.trattative = [proposta({ altra: 3, proponente: 2 })]
  tabelle.squadre = [...(tabelle.squadre as object[]), TERZA]
  tabelle.diritti = [recompra({ trattativa: 5, terzo: 7, terzo_entro: '2090-01-10' })]
  apri('/mercato/7')
  expect(await screen.findByText('Atletico Esempio ha la recompra su Verdi')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Vai alla recompra' })).toBeTruthy()
  premi('Rinuncio')
  await waitFor(() =>
    expect(chiamate('recompra_rinuncia')).toEqual([{ p_diritto: 4, p_trattativa: 7 }]),
  )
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
