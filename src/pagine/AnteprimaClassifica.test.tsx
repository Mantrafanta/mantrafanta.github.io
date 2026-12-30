import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { InClassifica } from '../importazione/riconosci'
import { AnteprimaClassifica } from './AnteprimaClassifica'

const { rpc, tabelle } = vi.hoisted(() => ({
  rpc: vi.fn(),
  tabelle: {} as Record<string, unknown>,
}))
vi.mock('../supabase', () => {
  const lettura = (tabella: string) => {
    const risposta = Promise.resolve({ data: tabelle[tabella], error: null })
    const q: Record<string, unknown> = { then: risposta.then.bind(risposta) }
    for (const f of ['select', 'order', 'eq', 'is', 'limit', 'single', 'overrideTypes'])
      q[f] = () => q
    return q
  }
  return { supabase: { rpc, from: lettura } }
})

const fatto = vi.fn()
beforeEach(() => {
  fatto.mockReset()
  rpc.mockReset().mockResolvedValue({ data: 1, error: null })
  tabelle.squadre = ['Uno', 'Due'].map((nome, i) => ({ id: i + 1, nome, nomi: [{ nome }] }))
  tabelle.stagioni = { anno: 2026 }
  tabelle.parametri = { valore: 36 }
  tabelle.classifiche = []
  tabelle.caricamenti = []
})
afterEach(cleanup)

const classifica = (giornate: number): InClassifica[] =>
  ['Uno', 'Due'].map((squadra, i) => ({
    posizione: i + 1,
    squadra,
    giocate: giornate,
    vinte: 0,
    pareggiate: giornate,
    perse: 0,
    gol: 20 + i,
  }))
const apri = (giornate: number) =>
  render(
    <AnteprimaClassifica
      nome="classifica.xlsx"
      impronta="abc"
      classifica={classifica(giornate)}
      fatto={fatto}
    />,
  )

test('a campionato in corso si salva solo come classifica di gennaio', async () => {
  apri(14)
  const giugno = await screen.findByRole<HTMLOptionElement>('option', { name: /^Giugno/ })
  expect(giugno.disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Conferma e salva' }))
  await waitFor(() => expect(fatto).toHaveBeenCalledWith('Classifica di gennaio, 14 giornate'))
  expect(rpc).toHaveBeenCalledWith(
    'classifica_importa',
    expect.objectContaining({
      p_momento: 'gennaio',
      p_squadre: expect.arrayContaining([
        { squadra: 2, posizione: 2, giocate: 14, vinte: 0, pareggiate: 14, perse: 0, gol: 21 },
      ]),
    }),
  )
})

test('a campionato finito propone giugno', async () => {
  apri(36)
  const scelta = await screen.findByLabelText<HTMLSelectElement>('Quale classifica è?')
  expect(scelta.value).toBe('giugno')
})

test('una classifica più vecchia non si può salvare', async () => {
  tabelle.classifiche = [{ squadra: 1, giocate: 16, gol: 30 }]
  apri(14)
  expect(await screen.findByText(/più vecchia dell'ultima/)).toBeTruthy()
  expect(
    screen.getByRole<HTMLButtonElement>('button', { name: 'Conferma: prima risolvi gli errori' })
      .disabled,
  ).toBe(true)
})
