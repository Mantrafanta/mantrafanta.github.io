import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { Bilancio, DatiBilanci, MovimentoSquadra } from '../bilanci'
import { Bilanci } from './Bilanci'
import { BilancioSquadra } from './BilancioSquadra'

const { leggi, movimenti } = vi.hoisted(() => ({ leggi: vi.fn(), movimenti: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../bilanci', async (vero) => ({
  ...(await vero<object>()),
  leggiBilanci: leggi,
  leggiMovimenti: movimenti,
}))
vi.mock('../schermo', () => ({ useSchermoLargo: () => false }))
vi.mock('../prestiti', () => ({ oggi: () => '2027-06-20' }))

const squadra = (altro: Partial<Bilancio>): Bilancio => ({
  id: 1,
  nome: 'Atletico Esempio',
  presidente: null,
  rosa: 700,
  leghe: null,
  nba: null,
  fpf: null,
  fattore: 0,
  ...altro,
})
const dati = (...squadre: Bilancio[]): DatiBilanci => ({
  stagione: '2026/27',
  stagioneFattore: '2026/27',
  obiettivo: 7000,
  squadre,
  fpf: {
    stagione: 2026,
    dal: '2027-02-05',
    al: '2027-08-28',
    confermato: false,
    manca: [],
    righe: [],
    movimenti: { 11: 'gol', 12: 'gol', 13: 'trattativa' },
    squadre: new Map(),
  },
})
const mov = (id: number, altro: Partial<MovimentoSquadra>): MovimentoSquadra => ({
  id,
  data: '2027-06-08',
  causale: 'gol',
  descrizione: `Movimento ${id}`,
  importo: 10,
  autore: 'Marta',
  ...altro,
})
const completa = squadra({
  leghe: { crediti: -3, letti_il: '2027-06-10' },
  nba: { posizione: 10, valore_rosa: 690, crediti: -3, base: 200, quota: -70, importo: 130 },
  fpf: {
    squadra: 1,
    voci: { residuo: 10, gol: 20, trattativa: 25 },
    totale: 55,
    prima: 0,
    dopo: 0.5,
  },
})

beforeEach(() => {
  movimenti
    .mockReset()
    .mockResolvedValue([
      mov(13, { causale: 'trattativa', data: '2027-08-28', importo: 25 }),
      mov(12, { importo: 25 }),
      mov(11, { importo: -5, autore: null }),
      mov(10, { data: '2027-01-07', importo: 217 }),
    ])
})
afterEach(cleanup)

const apri = (indirizzo: string) =>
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
          <Route path="bilanci" element={<Bilanci />} />
          <Route path="bilanci/:squadra" element={<BilancioSquadra />} />
        </Routes>
      </MemoryRouter>
    </ContestoSessione>,
  )

test('prima di gennaio non inventa niente: né crediti né NBA né FPF', async () => {
  leggi.mockResolvedValue(dati(squadra({}), squadra({ id: 2, nome: 'Real Prova' })))
  apri('/bilanci')
  const righe = await screen.findAllByRole('link', { name: /Rosa/ })
  expect(righe[0]!.textContent).toContain('Real Prova')
  expect(righe[0]!.textContent).toContain('NBA da confermare')
  expect(righe[0]!.textContent).not.toContain('FPF')
  screen.getByText('1400')
  screen.getByText(/I crediti si leggono su Leghe dopo il mercato di gennaio/)
})

test('con i saldi letti si vedono data, avvisi e FPF provvisorio', async () => {
  leggi.mockResolvedValue(dati(completa))
  apri('/bilanci')
  await screen.findByText('NBA +130, FPF +55 provvisorio')
  screen.getByText(/letti su Leghe il 10 giugno 2027/)
  screen.getByText('Atletico Esempio (−3)')
})

test('ogni voce dell’FPF si apre sui suoi movimenti', async () => {
  leggi.mockResolvedValue(dati(completa))
  apri('/bilanci/1')
  const voce = (await screen.findByText('Gol', { selector: 'strong' })).closest('details')!
  expect(within(voce).getAllByRole('listitem', { hidden: true })).toHaveLength(2)
  within(voce).getByText('+20')
  within(voce).getByText('+25')
  within(voce).getByText('−5')
  screen.getByText('Fattore casa 2027/28: da 0 a +0,5')
})

test('i movimenti futuri sono segnalati e si filtra per causale', async () => {
  leggi.mockResolvedValue(dati(squadra({})))
  apri('/bilanci/1')
  await screen.findByText('Movimento 10')
  screen.getByText('in arrivo')
  fireEvent.change(screen.getByLabelText('Causale'), { target: { value: 'trattativa' } })
  expect(screen.queryByText('Movimento 10')).toBeNull()
  screen.getByText('Movimento 13')
})
