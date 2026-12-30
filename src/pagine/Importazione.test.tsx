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
vi.mock('./AnteprimaClassifica', () => ({
  AnteprimaClassifica: ({ classifica }: { classifica: { squadra: string; gol: number }[] }) => (
    <p>Gol: {classifica.map((s) => `${s.squadra} ${s.gol}`).join(', ')}</p>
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

test('dal calendario si prendono i gol fino a una giornata', async () => {
  apri()
  scegli('1ª Giornata lega;;;;;;2ª Giornata lega;;;;\nUno;70;60;Due;1-0;;Due;60;80;Uno;0-3')
  expect(await screen.findByText('2 partite giocate')).toBeTruthy()
  expect(screen.getByText('Gol: Uno 4, Due 0')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Fino a quale giornata della Lega?'), {
    target: { value: '1' },
  })
  expect(screen.getByText('Gol: Uno 1, Due 0')).toBeTruthy()
})

test('un calendario senza risultati non si può usare', async () => {
  apri()
  scegli('1ª Giornata lega;;;;\nUno;0;0;Due;-')
  expect(await screen.findByText('Il campionato non è ancora iniziato')).toBeTruthy()
})
