import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { DatiSimulatore, Simulabile } from '../simulatore'
import { Simulatore } from './Simulatore'

const { leggiSimulatore, usaPerDichiarazione, chiama } = vi.hoisted(() => ({
  leggiSimulatore: vi.fn(),
  usaPerDichiarazione: vi.fn(),
  chiama: vi.fn(),
}))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))
vi.mock('../simulatore', async (vero) => ({
  ...(await vero<object>()),
  leggiSimulatore,
  usaPerDichiarazione,
}))

const verdi: Simulabile = {
  giocatore: 7,
  nome: 'Verdi',
  ruoli: ['A'],
  serie_a: null,
  prezzo: 15,
  contratto_anni: null,
  estivo: false,
  u21: false,
  conferma: 30,
  conferma_no: null,
  fvm_giugno: null,
  fvm_agosto: null,
  contratto_no: false,
}
const dati = (aperte: boolean) =>
  ({
    stagione: 2027,
    nome: '2027/28',
    asta: '2027-08-31',
    fissata: false,
    candidati: [verdi],
    regole: {
      slot_ordinari: 8,
      slot_extra: 3,
      slot_u21_coppa: 1,
      triennali_max: 3,
      biennali_max: 5,
    },
    coppa: false,
    oggi: { id: 1, rosa: [{ proprietaria: 1, contratto_al: null }], ceduti: [], valore: 15 },
    aperte,
  }) as unknown as DatiSimulatore

beforeEach(() => {
  localStorage.clear()
  chiama.mockReset()
  usaPerDichiarazione.mockReset().mockResolvedValue(undefined)
})
afterEach(cleanup)
function apri(aperte: boolean) {
  leggiSimulatore.mockResolvedValue(dati(aperte))
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: {
          id: 'm',
          nome: 'Marta',
          squadra: { id: 1, nome: 'Squadra Uno' },
          triumvirato: false,
          admin: false,
        },
      }}
    >
      <MemoryRouter initialEntries={['/bilanci/simulatore']}>
        <Routes>
          <Route path="bilanci/simulatore" element={<Simulatore />} />
          <Route path="altro/dichiarazione" element={<h1>Dichiarazione</h1>} />
        </Routes>
      </MemoryRouter>
    </ContestoSessione>,
  )
}
const scegli = (campo: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(campo), { target: { value } })

test('i conti cambiano a ogni scelta, senza scrivere niente nel database', async () => {
  apri(false)
  await screen.findByText('Verdi')
  scegli(/Scelta per Verdi/, 'conferma')
  scegli(/Contratto dopo l’asta per Verdi/, '2')
  expect(screen.getByRole('row', { name: 'Costo delle conferme 30 cr' })).toBeTruthy()
  expect(screen.getByRole('row', { name: 'Contratti 0 1' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Usa per la dichiarazione' })).toBeNull()
  // Si ritrova riaprendo la pagina.
  cleanup()
  apri(false)
  expect(await screen.findByRole('row', { name: 'Costo delle conferme 30 cr' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Ricomincia' }))
  expect(screen.getByRole('row', { name: 'Costo delle conferme 0 cr' })).toBeTruthy()
  expect(chiama).not.toHaveBeenCalled()
  expect(usaPerDichiarazione).not.toHaveBeenCalled()
})

test('con le dichiarazioni aperte le scelte passano alla bozza', async () => {
  apri(true)
  await screen.findByText('Verdi')
  scegli(/Scelta per Verdi/, 'conferma')
  fireEvent.click(screen.getByRole('button', { name: 'Usa per la dichiarazione' }))
  await waitFor(() =>
    expect(usaPerDichiarazione).toHaveBeenCalledWith(1, { come: { 7: 'conferma' }, contratti: {} }),
  )
  expect(await screen.findByRole('heading', { name: 'Dichiarazione' })).toBeTruthy()
})
