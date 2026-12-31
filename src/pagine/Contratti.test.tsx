import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { DatiContratti } from '../contratti'
import type { InRosa } from '../rose'
import { Contratti } from './Contratti'

const { leggi, chiama } = vi.hoisted(() => ({ leggi: vi.fn(), chiama: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))
vi.mock('../contratti', async (vero) => ({ ...(await vero<object>()), leggiContratti: leggi }))

// Giocatori inventati.
const giocatore = (id: number, nome: string, altro: Partial<InRosa> = {}): InRosa => ({
  giocatore: id,
  nome,
  reparto: 'D',
  ruoli: ['DC'],
  serie_a: 'Alfa',
  proprietaria: 1,
  squadra: 1,
  prezzo: 13,
  costo: null,
  prestito_al: null,
  contratto_al: null,
  contratto_anni: null,
  fvm: 12,
  u21: false,
  ...altro,
})
const dati = (contratti_al: string | null): DatiContratti => ({
  calendario: [
    {
      anno: 2026,
      nome: '2026/27',
      stato: 'in_corso',
      asta_il: '2026-08-28',
      dichiarazioni_al: null,
      contratti_al,
      clausole_dal: null,
      coppa: null,
    },
  ],
  limiti: {
    2026: {
      slot_ordinari: 8,
      slot_extra: 3,
      slot_u21_coppa: 1,
      triennali_max: 3,
      biennali_max: 5,
    },
  },
  contratti: [giocatore(1, 'Rossi', { contratto_al: '2029-06-30', contratto_anni: 3 })],
  senza: [giocatore(2, 'Neri')],
  nuovi: [],
  approvate: [],
})

beforeEach(() => {
  chiama.mockReset().mockResolvedValue(5)
  leggi.mockReset()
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
        <Contratti />
      </MemoryRouter>
    </ContestoSessione>,
  )

test('dopo l’asta si chiede un contratto nuovo, con la scadenza in chiaro', async () => {
  leggi.mockResolvedValue(dati('2099-09-15'))
  apri()
  fireEvent.change(await screen.findByLabelText('Giocatore'), { target: { value: '2' } })
  screen.getByText('Scade il 30 giugno 2028')
  fireEvent.click(screen.getByLabelText(/3 ANNI/))
  fireEvent.click(screen.getByRole('button', { name: 'Chiedi il contratto' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('contratto_richiedi', { p_giocatore: 2, p_anni: 3 }),
  )
})

test('fuori dal periodo non c’è il modulo', async () => {
  leggi.mockResolvedValue(dati(null))
  apri()
  await screen.findByText(/Si dichiarano dopo l’asta/)
  expect(screen.queryByRole('button', { name: 'Chiedi il contratto' })).toBeNull()
})
