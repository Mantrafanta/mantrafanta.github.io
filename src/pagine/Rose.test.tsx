import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { RosaSquadra } from './RosaSquadra'
import { Rose } from './Rose'
import { SchedaGiocatore } from './SchedaGiocatore'

const { tabelle, scheda } = vi.hoisted(() => ({
  tabelle: {} as Record<string, unknown>,
  scheda: {} as Record<string, unknown>,
}))
vi.mock('../supabase', () => {
  const richiesta = (tabella: string) => {
    const r = Object.assign(Promise.resolve({ data: tabelle[tabella], error: null }), {
      select: () => r,
      order: () => r,
      eq: () => r,
      in: () => r,
      gt: () => r,
      single: () => r,
      maybeSingle: () =>
        Promise.resolve({
          data: tabella === 'rose' ? scheda.oggi : (scheda[tabella] ?? null),
          error: null,
        }),
      overrideTypes: () => r,
    })
    return r
  }
  return {
    supabase: { from: richiesta, rpc: () => Promise.resolve({ data: '2026-12-30', error: null }) },
  }
})

// Giocatori e squadre inventati.
const giocatore = (id: number, nome: string, altro: object = {}) => ({
  giocatore: id,
  nome,
  reparto: 'D',
  ruoli: ['DC'],
  serie_a: 'Alfa',
  proprietaria: 1,
  squadra: 1,
  prezzo: 10,
  prestito_al: null,
  contratto_al: null,
  fvm: 12,
  u21: false,
  ...altro,
})

let largo = false
beforeEach(() => {
  largo = false
  vi.stubGlobal('matchMedia', () => ({
    matches: largo,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  Object.assign(tabelle, {
    stagioni: { anno: 2026 },
    squadre: [
      { id: 1, nome: 'Atletico Esempio' },
      { id: 2, nome: 'Real Prova' },
    ],
    utenti: [{ nome: 'Marta', squadra: 2 }],
    rose: [
      giocatore(11, 'Bianchi', { contratto_al: '2028-06-30' }),
      giocatore(12, 'Neri', { reparto: 'P', ruoli: ['POR'], prezzo: 1200, u21: true }),
      giocatore(13, 'Rossi', { squadra: 2, prestito_al: '2027-06-30' }),
      giocatore(21, 'Verdi', { proprietaria: 2, squadra: 2, fvm: null, serie_a: null, u21: null }),
    ],
    budget: [
      { squadra: 1, voce: 'valore_rosa', attuale: 1220, previsto: 1220 },
      { squadra: 1, voce: 'trattativa', attuale: -12, previsto: 2 },
      { squadra: 1, voce: 'residuo', attuale: 7, previsto: 7 },
    ],
    parametri: [
      { stagione: 2026, chiave: 'rosa_min', valore: 2 },
      { stagione: 2026, chiave: 'rosa_max', valore: 3 },
      { stagione: 2026, chiave: 'portieri_min', valore: 1 },
      { stagione: 2027, chiave: 'rosa_min', valore: 9 },
      { stagione: 2026, chiave: 'conferma_percento', valore: 200 },
      { stagione: 2026, chiave: 'svincolo_percento', valore: 50 },
    ],
    trattative: [],
    movimenti: [
      {
        id: 1,
        data: '2026-08-28',
        causale: 'trattativa',
        descrizione: 'Rossi',
        importo: -12,
        operazione: 'X-1',
      },
      {
        id: 2,
        data: '2099-01-01',
        causale: 'trattativa',
        descrizione: 'Gialli',
        importo: 14,
        operazione: null,
      },
      {
        id: 3,
        data: '2026-08-28',
        causale: 'residuo',
        descrizione: 'Resto',
        importo: 7,
        operazione: null,
      },
    ],
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function apri(indirizzo: string) {
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: {
          id: 'm',
          nome: 'Marta',
          squadra: { id: 2, nome: 'Real Prova' },
          triumvirato: false,
          admin: false,
        },
      }}
    >
      <MemoryRouter initialEntries={[indirizzo]}>
        <Routes>
          <Route path="rose" element={<Rose />} />
          <Route path="rose/:squadra" element={<RosaSquadra />} />
          <Route path="rose/giocatore/:giocatore" element={<SchedaGiocatore />} />
        </Routes>
      </MemoryRouter>
    </ContestoSessione>,
  )
}
const scegli = (filtro: string, valore: string) =>
  fireEvent.change(screen.getByLabelText(filtro), { target: { value: valore } })

test('la propria squadra è la prima e chi è fuori limite è segnalato', async () => {
  apri('/rose')
  await screen.findByText('2 squadre')
  expect(screen.getByText('Rose caricate il 30 dicembre 2026')).toBeTruthy()
  const [prima, seconda] = screen.getAllByRole('link')
  expect(prima!.textContent).toContain('Real Prova')
  expect(prima!.textContent).toContain('Tu, 2 giocatori')
  // 1220 di rosa e 5 crediti spesi in più di quelli ricevuti.
  expect(seconda!.textContent).toContain('1215budget')
  expect(screen.getByText('Real Prova è fuori limite')).toBeTruthy()
  expect(screen.getByText('0 portieri, il minimo è 1')).toBeTruthy()
  expect(screen.queryByText('Atletico Esempio è fuori limite')).toBeNull()
})

test('la rosa mostra limiti, reparti, contratti e prestiti', async () => {
  apri('/rose/1')
  expect(await screen.findByText('2/3')).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Portieri' })).toBeTruthy()
  expect(screen.getByText('Contratto 2028')).toBeTruthy()
  expect(screen.getByText('U21', { selector: 'span' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'In prestito ad altre squadre' })).toBeTruthy()
  expect(screen.getByText('In prestito a Real Prova fino al 30 giugno 2027')).toBeTruthy()
})

test('chi ha ricevuto il prestito vede di chi è, e i dati mancanti si leggono', async () => {
  apri('/rose/2')
  expect(
    await screen.findByText('In prestito di Atletico Esempio fino al 30 giugno 2027'),
  ).toBeTruthy()
  expect(screen.getByText(/prezzo 10, FVM non disponibile/)).toBeTruthy()
  expect(screen.getByText('Fuori listone', { selector: 'span' })).toBeTruthy()
  expect(screen.getByText('Rosa fuori limite')).toBeTruthy()
})

test('i filtri si sommano e i limiti restano quelli della rosa intera', async () => {
  apri('/rose/1')
  await screen.findByText('Bianchi')
  scegli('Contratto', 'Con contratto')
  expect(screen.queryByText('Neri')).toBeNull()
  expect(screen.getByText('Bianchi')).toBeTruthy()
  expect(screen.getByText('2/3')).toBeTruthy()
  scegli('Ruolo', 'POR')
  expect(screen.getByText('Nessun giocatore con questi filtri.')).toBeTruthy()
})

test('il budget si apre nelle sue voci e nei movimenti, con ciò che deve ancora arrivare', async () => {
  apri('/rose/1')
  expect(await screen.findByText('Rosa 1220, crediti −5')).toBeTruthy()
  expect(screen.getByText('previsto 1229')).toBeTruthy()
  expect(screen.getByText('Crediti sotto zero')).toBeTruthy()
  const dettaglio = screen.getByText('Budget').closest('details')!
  dettaglio.open = true
  fireEvent(dettaglio, new Event('toggle'))
  const trattative = (await screen.findByText('Trattative')).closest('details')!
  expect(trattative.textContent).toContain('−12previsto +2')
  expect(within(trattative).getByText('28/08/2026 · X-1')).toBeTruthy()
  expect(within(trattative).getByText('01/01/2099 · in arrivo')).toBeTruthy()
  expect(within(trattative).queryByText('Resto')).toBeNull()
  expect(within(screen.getByText('Residui').closest('details')!).getByText('Resto')).toBeTruthy()
})

test('sul computer la rosa è una tabella ordinabile, con i vuoti in fondo', async () => {
  largo = true
  apri('/rose/2')
  const tabella = await screen.findByRole('table', { name: 'Rosa' })
  const nomi = () =>
    within(tabella)
      .getAllByRole('row')
      .slice(1)
      .map((r) => r.firstChild!.textContent)
  expect(nomi()).toEqual(['Rossi', 'Verdi'])
  fireEvent.click(within(tabella).getByRole('button', { name: 'Giocatore' }))
  fireEvent.click(within(tabella).getByRole('button', { name: 'Giocatore' }))
  expect(nomi()).toEqual(['Verdi', 'Rossi'])
  fireEvent.click(within(tabella).getByRole('button', { name: 'FVM' }))
  expect(nomi()).toEqual(['Rossi', 'Verdi'])
  fireEvent.click(within(tabella).getByRole('button', { name: 'FVM' }))
  expect(nomi()).toEqual(['Rossi', 'Verdi'])
})

test('la rosa prevista mostra chi arriva e chi parte, e apre la trattativa', async () => {
  tabelle.trattative = [
    {
      id: 5,
      proponente: 1,
      altra: 2,
      effetto_il: '2099-08-28',
      giocatori: [
        { giocatore: 12, da: 1, prestito_al: null },
        { giocatore: 21, da: 2, prestito_al: null },
      ],
    },
  ]
  apri('/rose/1')
  const riga = async (nome: string) => (await screen.findByText(nome)).closest('a')!
  expect((await riga('Neri')).textContent).toContain('A Real Prova dal 28 agosto 2099In partenza')
  expect((await riga('Neri')).getAttribute('href')).toBe('/rose/giocatore/12')
  expect(screen.queryByText('Verdi')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Prevista' }))
  expect(screen.getByText(/concluse: 1 in arrivo, 1 in partenza\./)).toBeTruthy()
  expect((await riga('Verdi')).textContent).toContain('Da Real Prova dal 28 agosto 2099In arrivo')
  expect((await riga('Verdi')).getAttribute('href')).toBe('/mercato/5')
  expect((await riga('Neri')).getAttribute('href')).toBe('/mercato/5')
  expect((await riga('Bianchi')).getAttribute('href')).toBe('/rose/giocatore/11')
  // Senza Neri manca il portiere: i limiti sono quelli della rosa che ci sarà.
  expect(screen.getByText('0 portieri, il minimo è 1')).toBeTruthy()
  scegli('Stato', 'In arrivo')
  expect(screen.queryByText('Neri')).toBeNull()
})

test('senza trattative in attesa la rosa prevista è quella di oggi', async () => {
  apri('/rose/1?vista=prevista')
  expect(await screen.findByText(/è uguale a quella di oggi/)).toBeTruthy()
  expect(screen.getByText('2/3')).toBeTruthy()
})

test('una squadra che non esiste lo dice', async () => {
  apri('/rose/99')
  expect(await screen.findByText('Questa squadra non esiste.')).toBeTruthy()
})

test('un giocatore si trova in tutte le rose, anche senza accenti e apostrofi', async () => {
  tabelle.rose = [giocatore(31, "N'Dìcka E."), giocatore(32, 'Rossi', { squadra: 2 })]
  apri('/rose')
  const campo = await screen.findByLabelText('Cerca un giocatore o una squadra')
  fireEvent.change(campo, { target: { value: 'ndicka' } })
  expect(screen.getByText('1 risultato')).toBeTruthy()
  const trovato = screen.getByRole('link')
  expect(trovato.textContent).toContain("N'Dìcka E.")
  expect(trovato.textContent).toContain('Atletico Esempio')
  expect(trovato.getAttribute('href')).toBe('/rose/giocatore/31')
  fireEvent.change(campo, { target: { value: 'real' } })
  expect(screen.getByRole('link').getAttribute('href')).toBe('/rose/2')
  fireEvent.change(campo, { target: { value: 'xyz' } })
  expect(screen.getByText('Nessun risultato nelle rose della Lega.')).toBeTruthy()
  fireEvent.change(campo, { target: { value: " ' " } })
  expect(screen.getAllByRole('link')).toHaveLength(2)
})

test('la scheda mostra situazione, costi, FVM e passaggi', async () => {
  Object.assign(scheda, {
    giocatori: { nome: 'Rossi', ruoli: ['DC'], serie_a: 'Alfa', nato_il: null },
    oggi: giocatore(13, 'Rossi', { squadra: 2, prestito_al: '2027-06-30', prezzo: 55 }),
    costi: { conferma: 110, svincolo: 28 },
  })
  tabelle.fvm = [
    { valore: 30, fotografia: { data: '2026-06-10', momento: 'giugno' } },
    { valore: 37, fotografia: { data: '2026-08-28', momento: 'agosto' } },
  ]
  tabelle.tesseramenti = [
    { id: 2, squadra: 1, prezzo: 55, dal: '2027-01-10', al: null },
    { id: 1, squadra: 2, prezzo: 40, dal: null, al: '2027-01-10' },
  ]
  apri('/rose/giocatore/13')
  expect(await screen.findByText('In prestito a Real Prova')).toBeTruthy()
  expect(screen.getByText('110 cr')).toBeTruthy()
  expect(screen.getByText('28 cr')).toBeTruthy()
  expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual([
    'Agosto 2026',
    'Giugno 2026',
  ])
  expect(screen.getByText('Dal 10 gennaio 2027')).toBeTruthy()
  expect(screen.getByText(/Già in rosa all’avvio dell’app, fino al 10 gennaio 2027/)).toBeTruthy()
  expect(screen.getByText(/Manca la data di nascita/)).toBeTruthy()
})

test('sotto contratto la conferma non serve, e senza FVM lo svincolo non si calcola', async () => {
  Object.assign(scheda, {
    giocatori: { nome: 'Bianchi', ruoli: ['DC'], serie_a: null, nato_il: '2000-01-01' },
    oggi: giocatore(11, 'Bianchi', { contratto_al: '2028-06-30', serie_a: null, fvm: null }),
    costi: { conferma: null, svincolo: null },
  })
  tabelle.fvm = []
  tabelle.tesseramenti = []
  apri('/rose/giocatore/11')
  expect(await screen.findByText('Scade il 30 giugno 2028.')).toBeTruthy()
  expect(screen.getByText('Non serve: è sotto contratto')).toBeTruthy()
  expect(screen.getByText('Non calcolabile: manca il FVM')).toBeTruthy()
  expect(screen.getByText('Non è nell’ultimo listone')).toBeTruthy()
})

test('un giocatore che non esiste lo dice', async () => {
  Object.assign(scheda, { giocatori: null, oggi: null, costi: null })
  tabelle.fvm = []
  tabelle.tesseramenti = []
  apri('/rose/giocatore/99')
  expect(await screen.findByText('Questo giocatore non esiste.')).toBeTruthy()
})
