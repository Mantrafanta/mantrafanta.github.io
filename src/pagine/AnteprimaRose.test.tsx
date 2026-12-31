import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { SquadraNelFile } from '../importazione/riconosci'
import { oggi } from '../prestiti'
import { AnteprimaRose } from './AnteprimaRose'

const { rpc, tabelle } = vi.hoisted(() => ({
  rpc: vi.fn(),
  tabelle: {} as Record<string, unknown[]>,
}))
vi.mock('../supabase', () => {
  const lettura = (tabella: string) => {
    const risposta = Promise.resolve({ data: tabelle[tabella], error: null })
    const q: Record<string, unknown> = { then: risposta.then.bind(risposta) }
    for (const f of ['select', 'order', 'range', 'eq', 'is', 'in', 'limit', 'overrideTypes'])
      q[f] = () => q
    return q
  }
  return { supabase: { rpc, from: lettura } }
})

const fatto = vi.fn()
beforeEach(() => {
  fatto.mockReset()
  rpc.mockReset().mockResolvedValue({ data: 1, error: null })
  tabelle.giocatori = ['Rossi', 'Bianchi'].map((nome, i) => ({
    id: i + 1,
    nome,
    reparto: 'C',
    ruoli: ['C'],
    serie_a: 'Alfa',
  }))
  tabelle.squadre = [{ id: 1, nome: 'Squadra Uno', nomi: [{ nome: 'Squadra Uno' }] }]
  tabelle.rose = [
    { giocatore: 1, nome: 'Rossi', proprietaria: 1, squadra: 1, prezzo: 10, costo: null },
  ]
  tabelle.trattative = []
  tabelle.sessioni = []
  tabelle.caricamenti = []
})
afterEach(cleanup)

const apri = (...righe: [string, number][]) => {
  const rose: SquadraNelFile[] = [
    { nome: 'Squadra Uno', giocatori: righe.map(([nome, costo]) => ({ id: null, nome, costo })) },
  ]
  render(<AnteprimaRose nome="rose.xlsx" impronta="abc" rose={rose} fatto={fatto} />)
}

test('se coincidono si conferma solo il file, per aggiornare la data', async () => {
  apri(['Rossi', 10])
  expect(await screen.findByText("Le rose dell'app coincidono con il file")).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Conferma il file' }))
  await waitFor(() => expect(fatto).toHaveBeenCalledWith('Le rose non cambiano'))
  expect(rpc).toHaveBeenCalledWith(
    'rose_importa',
    expect.objectContaining({ p_data: null, p_acquisti: [], p_prezzi: [], p_prestiti: [] }),
  )
})

test('salva acquisti e costi di Leghe, solo dopo la conferma', async () => {
  apri(['Rossi', 12], ['Bianchi', 5])
  expect(await screen.findByText('Costi aggiornati da Leghe: 1')).toBeTruthy()
  expect(screen.getByText('Squadra Uno: da 10 a 12')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Data degli acquisti'), {
    target: { value: '2026-12-01' },
  })
  expect(rpc).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Conferma e salva' }))
  await waitFor(() =>
    expect(fatto).toHaveBeenCalledWith('Acquisti: 1, uscite: 0, costi aggiornati: 1, prestiti: 0'),
  )
  expect(rpc).toHaveBeenCalledWith('rose_importa', {
    p_file: 'rose.xlsx',
    p_impronta: 'abc',
    p_data: '2026-12-01',
    p_acquisti: [{ giocatore: 2, squadra: 1, prezzo: 5 }],
    p_uscite: [],
    p_prezzi: [{ giocatore: 1, squadra: 1, prima: 10, prezzo: 12 }],
    p_prestiti: [],
  })
})

test('il costo di chi vale il FVM di giugno si aggiorna, e il FVM resta', async () => {
  tabelle.rose = [{ ...(tabelle.rose![0] as object), prezzo: 24, costo: 10 }]
  apri(['Rossi', 12])
  expect(
    await screen.findByText('Squadra Uno: da 10 a 12. In rosa vale ancora il FVM, 24'),
  ).toBeTruthy()
})

test('propone il prestito a chi lo ha a costo 0, con le date da confermare', async () => {
  tabelle.squadre = ['Squadra Uno', 'Squadra Due'].map((nome, i) => ({
    id: i + 1,
    nome,
    nomi: [{ nome }],
  }))
  const riga = (costo: number) => [{ id: null, nome: 'Rossi', costo }]
  render(
    <AnteprimaRose
      nome="rose.xlsx"
      impronta="abc"
      rose={[
        { nome: 'Squadra Uno', giocatori: riga(10) },
        { nome: 'Squadra Due', giocatori: riga(0) },
      ]}
      fatto={fatto}
    />,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Sì, è in prestito a Squadra Due' }))
  expect(screen.getByText('Prestito di Rossi, da Squadra Uno a Squadra Due')).toBeTruthy()
  expect(screen.getByLabelText<HTMLInputElement>('Fino al').value).toMatch(/-06-30$/)
  fireEvent.change(screen.getByLabelText('Dal'), { target: { value: '2026-12-01' } })
  fireEvent.change(screen.getByLabelText('Fino al'), { target: { value: '2099-01-31' } })
  fireEvent.click(screen.getByRole('button', { name: 'Conferma e salva' }))
  await waitFor(() => expect(fatto).toHaveBeenCalled())
  expect(rpc).toHaveBeenCalledWith(
    'rose_importa',
    expect.objectContaining({
      p_data: null,
      p_acquisti: [],
      p_prestiti: [{ giocatore: 1, squadra: 2, dal: '2026-12-01', al: '2099-01-31' }],
    }),
  )
})

test('un giocatore sconosciuto blocca il salvataggio', async () => {
  apri(['Rossi', 10], ['Bianchi', 5], ['Mai Visto', 3])
  expect(await screen.findByText(/Mai Visto .* carica prima la lista calciatori/)).toBeTruthy()
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'Conferma: prima risolvi gli errori' })
      .disabled,
  ).toBe(true)
})

test('chi non è più nel file esce dalla rosa solo dopo la conferma', async () => {
  apri(['Bianchi', 5])
  expect(await screen.findByText('Escono dalle rose: 1')).toBeTruthy()
  expect(screen.getByText('Lascia Squadra Uno: nel file non c’è più')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Data degli acquisti'), {
    target: { value: '2026-12-01' },
  })
  expect(rpc).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Conferma e salva' }))
  await waitFor(() => expect(fatto).toHaveBeenCalled())
  expect(rpc).toHaveBeenCalledWith(
    'rose_importa',
    expect.objectContaining({ p_uscite: [{ giocatore: 1, squadra: 1 }] }),
  )
})

test('più prestiti si confermano con un solo tocco', async () => {
  tabelle.squadre = ['Squadra Uno', 'Squadra Due'].map((nome, i) => ({
    id: i + 1,
    nome,
    nomi: [{ nome }],
  }))
  const righe = (costo: number) => ['Rossi', 'Bianchi'].map((nome) => ({ id: null, nome, costo }))
  render(
    <AnteprimaRose
      nome="rose.xlsx"
      impronta="abc"
      rose={[
        { nome: 'Squadra Uno', giocatori: righe(10) },
        { nome: 'Squadra Due', giocatori: righe(0) },
      ]}
      fatto={fatto}
    />,
  )
  fireEvent.click(await screen.findByRole('button', { name: 'Prestiti: sì a tutti e 2' }))
  fireEvent.click(screen.getByRole('button', { name: 'Conferma e salva' }))
  await waitFor(() =>
    expect(fatto).toHaveBeenCalledWith('Acquisti: 1, uscite: 0, costi aggiornati: 0, prestiti: 2'),
  )
})

test('la data degli acquisti proposta è oggi', async () => {
  apri(['Rossi', 10], ['Bianchi', 5])
  expect((await screen.findByLabelText<HTMLInputElement>('Data degli acquisti')).value).toBe(oggi())
})
