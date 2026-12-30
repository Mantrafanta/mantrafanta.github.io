import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { Gestione } from './Gestione'

const { leggiAvvisi, leggiRose } = vi.hoisted(() => ({ leggiAvvisi: vi.fn(), leggiRose: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../avvisi', async (vero) => ({ ...(await vero<object>()), leggiAvvisi }))
vi.mock('../rose', async (vero) => ({ ...(await vero<object>()), leggiRose }))

beforeEach(() => {
  const avviso = { genere: 'fare', testo: '', entro: null, id: null }
  leggiAvvisi.mockReset().mockResolvedValue([
    { ...avviso, cosa: 'approvazioni', titolo: '2 operazioni da approvare' },
    { ...avviso, cosa: 'estiva', titolo: 'Dichiarazione estiva da inviare' },
  ])
  leggiRose.mockReset().mockResolvedValue({
    squadre: [
      { id: 1, nome: 'Squadra Uno', fuoriLimite: [] },
      { id: 2, nome: 'Squadra Due', fuoriLimite: ['41 giocatori, il massimo è 40'] },
    ],
  })
})
afterEach(cleanup)

const apri = (triumvirato: boolean, admin: boolean) =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra: null, triumvirato, admin },
      }}
    >
      <MemoryRouter>
        <Gestione />
      </MemoryRouter>
    </ContestoSessione>,
  )

test("un presidente non la apre nemmeno dall'indirizzo", () => {
  apri(false, false)
  expect(screen.getByText('Questa pagina è riservata a Triumvirato e admin.')).toBeTruthy()
  expect(screen.queryByRole('link', { name: /Stagione|Approvazioni|Utenti/ })).toBeNull()
  expect(leggiAvvisi).not.toHaveBeenCalled()
})

test('ognuno vede le voci del suo ruolo, le cose da gestire e le rose fuori limite', async () => {
  apri(true, false)
  expect(await screen.findByRole('link', { name: '2 operazioni da approvare' })).toBeTruthy()
  expect(screen.queryByText('Dichiarazione estiva da inviare')).toBeNull()
  expect(screen.getByRole('link', { name: /Squadra Due.*41 giocatori/ })).toBeTruthy()
  expect(screen.queryByText('Squadra Uno')).toBeNull()
  expect(screen.getByRole('link', { name: /Sessioni di mercato/ })).toBeTruthy()
  expect(screen.queryByRole('link', { name: /Utenti e ruoli/ })).toBeNull()
})
