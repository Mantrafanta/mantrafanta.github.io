import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { DatiRegolamento } from '../regolamento'
import { Regolamento } from './Regolamento'

const { leggiRegolamento, salvaRegolamento } = vi.hoisted(() => ({
  leggiRegolamento: vi.fn(),
  salvaRegolamento: vi.fn(),
}))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../regolamento', async (vero) => ({
  ...(await vero<object>()),
  leggiRegolamento,
  salvaRegolamento,
}))

const dati: DatiRegolamento = {
  regolamenti: [
    {
      stagione: 2026,
      testo: '# 7. Rosa\nAlmeno tre portieri.\n# 12. Contratti\n## 12.1 Slot\nOtto ordinari.',
      differenze: 'Una colonna è al contrario.',
      aggiornato_il: '2026-12-30T10:00:00Z',
    },
  ],
  parametri: {
    stagioni: [
      { anno: 2026, nome: '2026/27', stato: 'in_corso' },
      { anno: 2027, nome: '2027/28', stato: 'preparazione' },
    ],
    definizioni: [
      {
        chiave: 'rosa_max',
        argomento: 'rose',
        nome: 'Giocatori massimi',
        unita: 'giocatori',
        passo: 1,
        minimo: 1,
        massimo: 99,
        regola: '7',
      },
    ],
    valori: [
      { stagione: 2026, chiave: 'rosa_max', valore: 40 },
      { stagione: 2027, chiave: 'rosa_max', valore: 42 },
    ],
    squadre: [],
  },
}
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  leggiRegolamento.mockReset().mockResolvedValue(dati)
  salvaRegolamento.mockReset().mockResolvedValue(null)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const apri = (admin: boolean, indirizzo = '/altro/regolamento') =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra: null, triumvirato: false, admin },
      }}
    >
      <MemoryRouter initialEntries={[indirizzo]}>
        <Regolamento />
      </MemoryRouter>
    </ContestoSessione>,
  )
const capitolo = (nome: string) =>
  screen.getByText(nome, { selector: 'summary strong' }).closest('details')!

test('un collegamento apre il capitolo giusto', async () => {
  apri(false, '/altro/regolamento?punto=12.1')
  await screen.findByText('Otto ordinari.')
  expect(capitolo('12. Contratti').open).toBe(true)
  expect(capitolo('7. Rosa').open).toBe(false)
  expect(screen.queryByRole('button', { name: 'Modifica il testo' })).toBeNull()
})

test('i valori sono quelli della stagione scelta', async () => {
  apri(false)
  fireEvent.click(await screen.findByRole('button', { name: 'Valori applicati' }))
  expect(screen.getByText('40')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Stagione'), { target: { value: '2027' } })
  expect(screen.getByText('42')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Differenze' }))
  expect(screen.getByText('Una colonna è al contrario.')).toBeTruthy()
  expect(screen.getByText(/ancora quello della stagione precedente/)).toBeTruthy()
})

test("l'admin aggiorna il testo", async () => {
  apri(true)
  fireEvent.click(await screen.findByRole('button', { name: 'Modifica il testo' }))
  fireEvent.change(screen.getByLabelText('Testo'), { target: { value: '# 1. Nuovo' } })
  fireEvent.click(screen.getByRole('button', { name: 'Salva per tutti' }))
  await waitFor(() =>
    expect(salvaRegolamento).toHaveBeenCalledWith(
      2026,
      '# 1. Nuovo',
      'Una colonna è al contrario.',
    ),
  )
  expect(await screen.findByRole('button', { name: 'Modifica il testo' })).toBeTruthy()
})
