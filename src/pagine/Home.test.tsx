import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { Avvisato } from '../avvisi'
import type { Calendario } from '../calendario'
import { CambioPassword } from '../componenti/CambioPassword'
import { prossimaData, type DatiHome } from '../home'
import type { InRosa } from '../rose'
import { Home } from './Home'

const { leggiHome, updateUser } = vi.hoisted(() => ({ leggiHome: vi.fn(), updateUser: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: { auth: { updateUser } } }))
vi.mock('../home', async (vero) => ({ ...(await vero<object>()), leggiHome }))
afterEach(cleanup)

const giocatore = (altro: Partial<InRosa>) =>
  ({
    giocatore: 1,
    proprietaria: 1,
    squadra: 1,
    prezzo: 10,
    contratto_al: null,
    ...altro,
  }) as InRosa
const avviso = (altro: Partial<Avvisato>): Avvisato => ({
  genere: 'fare',
  cosa: 'estiva',
  titolo: 'Dichiarazione estiva da inviare',
  testo: 'Contratti e conferme',
  entro: null,
  id: null,
  ...altro,
})
const dati = (altro: Partial<DatiHome> = {}): DatiHome => ({
  avvisi: [],
  fase: 'Mercato invernale e gol',
  prossima: { data: '2027-02-04', testo: 'ultimo giorno di Mercato invernale' },
  mia: {
    id: 1,
    nome: 'Squadra Uno',
    presidente: 'Marta',
    // Il secondo è in prestito da un'altra squadra: il suo contratto non conta.
    rosa: [
      giocatore({ contratto_al: '2027-06-30' }),
      giocatore({ giocatore: 2, proprietaria: 2, contratto_al: '2027-06-30' }),
    ],
    ceduti: [giocatore({ giocatore: 3, squadra: 2, contratto_al: '2028-06-30' })],
    portieri: 3,
    valore: 12345,
    fuoriLimite: [],
  },
  limiti: { rosa_min: 25, rosa_max: 40, portieri_min: 3, slot_ordinari: 8 },
  scadenze: [],
  ultime: [],
  squadre: new Map(),
  ...altro,
})
function apri(d: DatiHome) {
  leggiHome.mockResolvedValue(d)
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: {
          id: 'm',
          nome: 'Marta',
          squadra: { id: 1, nome: 'Squadra Uno' },
          triumvirato: true,
          admin: false,
        },
      }}
    >
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </ContestoSessione>,
  )
}

test('i numeri portano al loro dettaglio', async () => {
  apri(dati())
  const valore = await screen.findByRole('link', { name: 'Valore rosa: 12.345' })
  expect(valore.getAttribute('href')).toBe('/bilanci/1')
  expect(screen.getByRole('link', { name: 'Giocatori: 2/40' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Contratti: 2/8' })).toBeTruthy()
  expect(
    screen.getByText('Prossima data: 4 febbraio 2027, ultimo giorno di Mercato invernale.'),
  ).toBeTruthy()
  expect(screen.getByText('Non hai niente da fare.')).toBeTruthy()
})

test('le cose della squadra e quelle della Lega restano distinte', async () => {
  apri(
    dati({
      avvisi: [
        avviso({}),
        avviso({ cosa: 'approvazioni', titolo: '2 operazioni da approvare' }),
        avviso({ genere: 'info', cosa: 'mercato', titolo: 'Il mercato sta per chiudere' }),
      ],
    }),
  )
  expect(await screen.findByRole('link', { name: /Dichiarazione estiva da inviare/ })).toBeTruthy()
  expect(screen.getByRole('link', { name: /Gestione.*2 operazioni da approvare/ })).toBeTruthy()
  expect(screen.getByRole('link', { name: /Tutti gli avvisi.*1 informazione/ })).toBeTruthy()
})

test('la prossima data è la più vicina, oggi compreso', () => {
  const stagione: Calendario = {
    anno: 2027,
    nome: '2027/28',
    stato: 'preparazione',
    asta_il: '2027-08-28',
    dichiarazioni_al: '2027-08-20T22:30:00Z',
    contratti_al: null,
    clausole_dal: null,
    coppa: null,
  }
  const mercato = { id: 1, nome: 'Mercato estivo', dal: '2027-07-01', al: '2027-08-28' }
  const il = (giorno: string) => prossimaData([stagione], [mercato], giorno)
  expect(il('2027-07-01')).toEqual({ data: '2027-07-01', testo: 'apre Mercato estivo' })
  // Le 22:30 di Greenwich sono già il giorno dopo in Italia.
  expect(il('2027-07-02')?.data).toBe('2027-08-21')
  expect(il('2027-08-29')).toBeUndefined()
})

test('la password si cambia solo se le due sono uguali', async () => {
  updateUser.mockResolvedValue({ error: null })
  render(<CambioPassword />)
  const scrivi = (campo: string, value: string) =>
    fireEvent.change(screen.getByLabelText(campo), { target: { value } })
  const premi = () => fireEvent.submit(screen.getByLabelText('Password nuova').closest('form')!)
  scrivi('Password nuova', 'prova-inventata')
  scrivi('Ripeti la password nuova', 'un-altra-cosa')
  premi()
  expect(screen.getByText('Le due password non sono uguali.')).toBeTruthy()
  expect(updateUser).not.toHaveBeenCalled()
  scrivi('Ripeti la password nuova', 'prova-inventata')
  premi()
  expect(await screen.findByText('Password cambiata')).toBeTruthy()
  expect(updateUser).toHaveBeenCalledWith({ password: 'prova-inventata' })
})
