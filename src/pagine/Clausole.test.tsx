import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { clausoleAperte, type DatiClausole } from '../clausole'
import type { Calendario } from '../calendario'
import { Clausole } from './Clausole'

const { leggi, chiama } = vi.hoisted(() => ({ leggi: vi.fn(), chiama: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))
vi.mock('../clausole', async (vero) => ({ ...(await vero<object>()), leggiClausole: leggi }))

const stagione: Calendario = {
  anno: 2026,
  nome: '2026/27',
  stato: 'in_corso',
  asta_il: '2026-08-28',
  dichiarazioni_al: null,
  contratti_al: null,
  clausole_dal: '2027-02-10',
  coppa: null,
}
// Giocatori e squadre inventati.
const dati = (altro: Partial<DatiClausole> = {}): DatiClausole => ({
  aperta: stagione,
  quante: 3,
  sceglibili: ['Rossi', 'Neri', 'Verdi', 'Gialli', 'Bianchi'].map((nome, i) => ({
    giocatore: i + 1,
    nome,
    ruoli: ['DC'],
    serie_a: 'Alfa',
    fvm: i === 4 ? null : 10 + i,
    importo: i === 4 ? null : 20 + 2 * i,
  })),
  sospesa: undefined,
  lega: [
    { squadra: 1, nome: 'Atletico Esempio', clausole: [] },
    {
      squadra: 2,
      nome: 'Real Prova',
      clausole: [{ giocatore: 9, nome: 'Celesti', importo: 1200 }],
    },
  ],
  mercatoAperto: false,
  ...altro,
})

beforeEach(() => {
  chiama.mockReset().mockResolvedValue(5)
  leggi.mockReset().mockResolvedValue(dati())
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
        <Clausole />
      </MemoryRouter>
    </ContestoSessione>,
  )
const spunta = (nome: RegExp) => fireEvent.click(screen.getByLabelText(nome))

test('si inviano esattamente tre clausole, il doppio del FVM', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  apri()
  await screen.findByText('FVM 12')
  screen.getByText('24 cr')
  expect(screen.getByLabelText(/Bianchi/)).toHaveProperty('disabled', true)
  spunta(/Rossi/)
  spunta(/Neri/)
  expect(screen.getByRole('button', { name: 'Invia: ne manca 1' })).toHaveProperty('disabled', true)
  spunta(/Verdi/)
  expect(screen.getByLabelText(/Gialli/)).toHaveProperty('disabled', true)
  fireEvent.click(screen.getByRole('button', { name: 'Invia al Triumvirato' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('clausole_dichiara', { p_giocatori: [1, 2, 3] }),
  )
})

test('si vedono quelle della Lega; la trattativa si apre solo a mercato aperto', async () => {
  apri()
  await screen.findByText('Celesti')
  screen.getByText(/1200/)
  expect(screen.queryByText('Nuova trattativa')).toBeNull()
  cleanup()
  leggi.mockResolvedValue(dati({ aperta: undefined, mercatoAperto: true }))
  apri()
  await screen.findByText('Nuova trattativa')
  screen.getByText(/Si scelgono dopo il mercato di gennaio/)
  expect(screen.queryByRole('checkbox')).toBeNull()
})

test('il periodo comincia il giorno scelto e finisce il 30 giugno', () => {
  const aperta = (giorno: string) => !!clausoleAperte([stagione], giorno)
  expect(['2027-02-09', '2027-02-10', '2027-06-30', '2027-07-01'].map(aperta)).toEqual([
    false,
    true,
    true,
    false,
  ])
})
