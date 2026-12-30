import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Caricamento } from '../importazione/storico'
import { StoricoCaricamenti } from './StoricoCaricamenti'

const { rpc, archivio } = vi.hoisted(() => ({
  rpc: vi.fn(),
  archivio: { caricamenti: [] as unknown[] },
}))
vi.mock('../supabase', () => {
  const from = () => {
    const risposta = Promise.resolve({ data: archivio.caricamenti, error: null })
    const q: Record<string, unknown> = { then: risposta.then.bind(risposta) }
    for (const f of ['select', 'order', 'overrideTypes']) q[f] = () => q
    return q
  }
  return { supabase: { rpc, from } }
})

const riga = (id: number, tipo: string, annullato = false): Caricamento => ({
  id,
  tipo,
  file: `file-${id}.xlsx`,
  creato_il: '2026-12-01T10:00:00Z',
  annullato_il: annullato ? '2026-12-02T10:00:00Z' : null,
})
beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: null, error: null })
  archivio.caricamenti = [
    riga(4, 'rose', true),
    riga(3, 'rose'),
    riga(2, 'lista'),
    riga(1, 'lista'),
  ]
})
afterEach(cleanup)

test('si annulla solo l’ultimo valido di ogni tipo', async () => {
  render(<StoricoCaricamenti />)
  await screen.findByText('Caricamenti')
  const nomi = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))
  expect(nomi).toEqual(['Annulla file-3.xlsx', 'Annulla file-2.xlsx'])
  expect(screen.getAllByText('Annullato')).toHaveLength(1)
})

test('prima di annullare chiede conferma', async () => {
  render(<StoricoCaricamenti />)
  fireEvent.click(await screen.findByRole('button', { name: 'Annulla file-3.xlsx' }))
  expect(rpc).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'No, lascia tutto' }))
  expect(screen.queryByText('Annullare questo caricamento?')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Annulla file-3.xlsx' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sì, annulla' }))
  expect(await screen.findByText(/i dati sono tornati come prima/)).toBeTruthy()
  expect(rpc).toHaveBeenCalledWith('caricamento_annulla', { p_caricamento: 3 })
})

test('se non si può più, spiega perché', async () => {
  const perche = 'Non si può più annullare: qualcosa registrato dopo dipende da questi dati'
  rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: perche } })
  render(<StoricoCaricamenti />)
  fireEvent.click(await screen.findByRole('button', { name: 'Annulla file-2.xlsx' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sì, annulla' }))
  expect(await screen.findByText(perche)).toBeTruthy()
})

test('senza caricamenti la sezione non compare', async () => {
  archivio.caricamenti = []
  const { container } = render(<StoricoCaricamenti />)
  await waitFor(() => expect(container.textContent).toBe(''))
})
