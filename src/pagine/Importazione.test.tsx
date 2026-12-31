import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { Importazione } from './Importazione'

vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('./AnteprimaRose', () => ({
  AnteprimaRose: (p: { rose: { nome: string }[]; fatto: (r: string) => void }) => (
    <>
      <p>Confronto: {p.rose.map((s) => s.nome).join(', ')}</p>
      <button onClick={() => p.fatto('Rose salvate')}>Conferma le rose</button>
    </>
  ),
}))
vi.mock('./AnteprimaLista', () => ({
  AnteprimaLista: ({ fatto }: { fatto: (r: string, conFvm: boolean) => void }) => (
    <>
      <button onClick={() => fatto('Lista salvata', false)}>Conferma la lista</button>
      <button onClick={() => fatto('FVM salvato', true)}>Conferma con il FVM</button>
    </>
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
const scegli = (...testi: string[]) =>
  fireEvent.change(screen.getByLabelText('File da controllare'), {
    target: { files: testi.map((testo, i) => new File([testo], `prova${i + 1}.csv`)) },
  })
const LISTA =
  '#;Nome;Sq.;R.;R.MANTRA;FVM/1000;FantaSquadra;Costo\n1;Rossi;Alfa;C;C;10;Squadra Uno;5\n2;Verdi;Alfa;C;C;10;;'
const ROSE = 'Squadra Due;costo\nRossi;10\ntotale;10'
const premi = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))

test('chi non è admin non può caricare file', () => {
  apri(false)
  expect(screen.queryByText('Scegli i file')).toBeNull()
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

test('dalla sola lista si confermano prima i giocatori, poi le rose', async () => {
  apri()
  scegli(LISTA)
  expect(await screen.findByText('Dopo la conferma: Rose')).toBeTruthy()
  expect(screen.queryByText(/^Confronto/)).toBeNull()
  premi('Conferma la lista')
  expect(screen.getByText('Confronto: Squadra Uno')).toBeTruthy()
  premi('Conferma le rose')
  expect(screen.getByText('Lista salvata. Rose salvate.')).toBeTruthy()
})

test('con il FVM le rose della lista non si confrontano', async () => {
  apri()
  scegli(LISTA)
  await screen.findByText('Dopo la conferma: Rose')
  premi('Conferma con il FVM')
  expect(screen.queryByText(/^Confronto/)).toBeNull()
  expect(screen.getByText('FVM salvato.')).toBeTruthy()
})

test('più file insieme: prima la lista, e il file Rose vale più delle rose nella lista', async () => {
  apri()
  scegli(ROSE, LISTA)
  await screen.findByText('Dopo la conferma: Rose')
  premi('Conferma la lista')
  expect(screen.getByText('Confronto: Squadra Due')).toBeTruthy()
})

test('due file dello stesso tipo o uno sconosciuto fermano tutto', async () => {
  apri()
  scegli(ROSE, ROSE)
  expect(await screen.findByText(/prova1.csv e prova2.csv servono alla stessa cosa/)).toBeTruthy()
  scegli(LISTA, 'Pane;2')
  expect(await screen.findByText(/^prova2.csv: Non riconosco/)).toBeTruthy()
})
