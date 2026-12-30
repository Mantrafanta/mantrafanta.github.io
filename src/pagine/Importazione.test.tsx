import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { Importazione } from './Importazione'

vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('./AnteprimaRose', () => ({
  AnteprimaRose: ({ rose }: { rose: { nome: string }[] }) => (
    <p>Confronto: {rose.map((s) => s.nome).join(', ')}</p>
  ),
}))
vi.mock('./StoricoCaricamenti', () => ({ StoricoCaricamenti: () => null }))
afterEach(cleanup)

function apri(admin = true) {
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra: null, triumvirato: true, admin },
      }}
    >
      <MemoryRouter>
        <Importazione />
      </MemoryRouter>
    </ContestoSessione>,
  )
}
const scegli = (testo: string) =>
  fireEvent.change(screen.getByLabelText('File da controllare'), {
    target: { files: [new File([testo], 'prova.csv')] },
  })

test('chi non è admin non può caricare file', () => {
  apri(false)
  expect(screen.queryByText('Scegli un file')).toBeNull()
})

test('mostra che cosa contiene il file', async () => {
  apri()
  scegli('Squadra Uno;costo;;Squadra Due;costo\nRossi;10;;Verdi;7\ntotale;10;;totale;7')
  expect(await screen.findByText('2 squadre, 2 giocatori')).toBeTruthy()
  expect(screen.getByText('Il file è completo e leggibile')).toBeTruthy()
  expect(screen.getByText('Confronto: Squadra Uno, Squadra Due')).toBeTruthy()
})

test('mostra gli errori, poi si può scegliere un altro file', async () => {
  apri()
  scegli('Squadra Uno;costo\nRossi;10\ntotale;12')
  expect(await screen.findByText('1 errore nel file')).toBeTruthy()
  expect(screen.queryByText('Il file è completo e leggibile')).toBeNull()
  expect(screen.queryByText(/^Confronto/)).toBeNull()
  scegli('Pane;2')
  expect(await screen.findByText('File non riconosciuto')).toBeTruthy()
})
