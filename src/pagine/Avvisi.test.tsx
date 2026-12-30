import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { Avvisato } from '../avvisi'
import { Avvisi } from './Avvisi'

const { chiama } = vi.hoisted(() => ({ chiama: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))
afterEach(cleanup)

const avviso = (altro: Partial<Avvisato>): Avvisato => ({
  genere: 'fare',
  cosa: 'rosa',
  titolo: 'La tua rosa è fuori limite',
  testo: '1 portiere, il minimo è 3',
  entro: null,
  id: null,
  ...altro,
})
function apri(avvisi: Avvisato[]) {
  chiama.mockResolvedValue(avvisi)
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: {
          id: 's',
          nome: 'Sara',
          squadra: { id: 3, nome: 'Squadra Tre' },
          triumvirato: false,
          admin: false,
        },
      }}
    >
      <MemoryRouter>
        <Avvisi />
      </MemoryRouter>
    </ContestoSessione>,
  )
}

test('ogni avviso porta dove si risolve', async () => {
  apri([
    avviso({}),
    avviso({ genere: 'info', cosa: 'trattativa', titolo: 'Verdi ⇄ Neri', id: 12 }),
    avviso({
      genere: 'info',
      cosa: 'giocatore',
      titolo: 'Prestito di Verdi',
      entro: '2027-01-20',
      id: 7,
    }),
  ])
  const indirizzo = async (nome: RegExp) =>
    (await screen.findByRole('link', { name: nome })).getAttribute('href')
  expect(await indirizzo(/fuori limite/)).toBe('/rose/3')
  expect(await indirizzo(/Verdi ⇄ Neri/)).toBe('/mercato/12')
  expect(await indirizzo(/Prestito di Verdi.*Il 20 gennaio 2027/)).toBe('/rose/giocatore/7')
})

test('senza avvisi lo dice', async () => {
  apri([])
  expect(await screen.findByText('Non hai niente da fare.')).toBeTruthy()
  expect(screen.getByText('Nessuna novità per la tua squadra.')).toBeTruthy()
})
