import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { RosaSquadra } from './RosaSquadra'
import { Rose } from './Rose'

const { tabelle } = vi.hoisted(() => ({ tabelle: {} as Record<string, unknown> }))
vi.mock('../supabase', () => {
  const richiesta = (tabella: string) => {
    const r = Object.assign(Promise.resolve({ data: tabelle[tabella], error: null }), {
      select: () => r,
      order: () => r,
      eq: () => r,
      in: () => r,
      single: () => r,
      overrideTypes: () => r,
    })
    return r
  }
  return { supabase: { from: richiesta } }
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
    saldi: [
      { stagione: 2026, squadra: 1, importo: -12 },
      { stagione: 2026, squadra: 1, importo: 2 },
      { stagione: 2027, squadra: 1, importo: 99 },
    ],
    parametri: [
      { stagione: 2026, chiave: 'rosa_min', valore: 2 },
      { stagione: 2026, chiave: 'rosa_max', valore: 3 },
      { stagione: 2026, chiave: 'portieri_min', valore: 1 },
      { stagione: 2027, chiave: 'rosa_min', valore: 9 },
    ],
    movimenti: [
      { id: 1, data: '2026-08-28', descrizione: 'Rossi', importo: -12, operazione: 'X-1' },
      { id: 2, data: '2027-01-01', descrizione: 'Gialli', importo: 2, operazione: null },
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
  const [prima, seconda] = screen.getAllByRole('link')
  expect(prima!.textContent).toContain('Real Prova')
  expect(prima!.textContent).toContain('Tu, 2 giocatori')
  // Il prestito conta nel valore di chi lo possiede: 10 + 1200 + 10.
  expect(seconda!.textContent).toContain('1220')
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

test('il saldo si apre e mostra i suoi movimenti', async () => {
  apri('/rose/1')
  expect(await screen.findByText('−10')).toBeTruthy()
  const dettaglio = screen.getByText('Saldo crediti').closest('details')!
  dettaglio.open = true
  fireEvent(dettaglio, new Event('toggle'))
  expect(await screen.findByText('28/08/2026 · X-1')).toBeTruthy()
  expect(screen.getByText('−12')).toBeTruthy()
  expect(screen.getByText('+2')).toBeTruthy()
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

test('una squadra che non esiste lo dice', async () => {
  apri('/rose/99')
  expect(await screen.findByText('Questa squadra non esiste.')).toBeTruthy()
})
