import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { Parametri } from './Parametri'

const { rpc, tabelle } = vi.hoisted(() => ({
  rpc: vi.fn(),
  tabelle: {} as Record<string, unknown[]>,
}))
vi.mock('../supabase', () => {
  const richiesta = (tabella: string) => {
    const r = Object.assign(Promise.resolve({ data: tabelle[tabella], error: null }), {
      select: () => r,
      order: () => r,
    })
    return r
  }
  return { supabase: { rpc, from: richiesta } }
})

const definizione = (chiave: string, argomento: string, nome: string, unita: string) => ({
  chiave,
  argomento,
  nome,
  unita,
  passo: 1,
  minimo: 0,
  massimo: 100000,
  regola: '7',
})

beforeEach(() => {
  Object.assign(tabelle, {
    stagioni: [
      { anno: 2026, nome: '2026/27', stato: 'in_corso' },
      { anno: 2027, nome: '2027/28', stato: 'preparazione' },
    ],
    parametri_definizioni: [
      definizione('rosa_min', 'rose', 'Giocatori minimi', 'giocatori'),
      definizione('costo_pareggio', 'cassa', 'Pareggio', 'centesimi'),
    ],
    parametri: [
      { stagione: 2026, chiave: 'rosa_min', valore: 23 },
      { stagione: 2027, chiave: 'rosa_min', valore: 25 },
      { stagione: 2026, chiave: 'costo_pareggio', valore: 50 },
      { stagione: 2027, chiave: 'costo_pareggio', valore: 50 },
    ],
    squadre: [
      {
        id: 1,
        nome: 'Squadra Uno',
        nomi: [
          { id: 10, nome: 'Squadra Uno' },
          { id: 11, nome: 'Sq. Uno' },
        ],
      },
    ],
  })
  rpc.mockReset().mockResolvedValue({ data: null, error: null })
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra: null, triumvirato: false, admin: true },
      }}
    >
      <MemoryRouter>
        <Parametri />
      </MemoryRouter>
    </ContestoSessione>,
  )
})
afterEach(cleanup)

const scrivi = (campo: RegExp | string, valore: string) =>
  fireEvent.change(screen.getByLabelText(campo), { target: { value: valore } })
const premi = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))

test('a stagione iniziata si salva con il motivo, anche da schede diverse', async () => {
  await screen.findByLabelText(/Giocatori minimi/)
  expect(screen.queryByRole('button', { name: 'Salva' })).toBeNull()
  scrivi(/Giocatori minimi/, '24')
  premi('Cassa')
  // Gli euro si scrivono in euro e si salvano in centesimi.
  expect((screen.getByLabelText(/Pareggio/) as HTMLInputElement).value).toBe('0.5')
  scrivi(/Pareggio/, '0.57')
  expect(screen.getByText('2 valori cambiati')).toBeTruthy()
  premi('Continua')
  scrivi('Perché cambi?', 'Deciso insieme')
  fireEvent.submit(screen.getByRole('button', { name: 'Salva' }).closest('form')!)
  expect(await screen.findByText('Modifiche salvate')).toBeTruthy()
  expect(rpc).toHaveBeenCalledWith('parametri_modifica', {
    p_stagione: 2026,
    p_valori: { rosa_min: 24, costo_pareggio: 57 },
    p_motivo: 'Deciso insieme',
  })
})

test('per la stagione in preparazione il motivo non serve e si vede il valore di prima', async () => {
  fireEvent.change(await screen.findByLabelText('Stagione'), { target: { value: '2027' } })
  expect(screen.getByText(/2026\/27: 23/)).toBeTruthy()
  scrivi(/Giocatori minimi/, '26')
  expect(screen.queryByLabelText('Perché cambi?')).toBeNull()
  scrivi(/Giocatori minimi/, '25')
  expect(screen.queryByText('1 valore cambiato')).toBeNull()
})

test('un valore rifiutato resta scritto, con il motivo del rifiuto', async () => {
  rpc.mockResolvedValue({
    data: null,
    error: { code: 'P0001', message: '"Giocatori minimi" non può superare "Giocatori massimi"' },
  })
  await screen.findByLabelText(/Giocatori minimi/)
  scrivi(/Giocatori minimi/, '55')
  premi('Continua')
  fireEvent.submit(screen.getByRole('button', { name: 'Salva' }).closest('form')!)
  expect(await screen.findByText(/non può superare/)).toBeTruthy()
  expect((screen.getByLabelText(/Giocatori minimi/) as HTMLInputElement).value).toBe('55')
})

test('le varianti del nome si aggiungono e si tolgono', async () => {
  await screen.findByLabelText('Stagione')
  premi('Nomi delle squadre')
  expect(screen.getByText('1 altro nome')).toBeTruthy()
  premi('Togli Sq. Uno')
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('squadra_nome_togli', { p_nome: 11 }))
  await screen.findByText('Tolto: Sq. Uno')
  scrivi('Altro nome usato nei file', 'Uno FC')
  premi('Aggiungi')
  await waitFor(() =>
    expect(rpc).toHaveBeenCalledWith('squadra_nome_aggiungi', { p_squadra: 1, p_nome: 'Uno FC' }),
  )
})
