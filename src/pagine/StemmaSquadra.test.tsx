import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { ContestoSessione, type Utente } from '../accesso/sessione'
import { FornitoreStemmi } from '../componenti/FornitoreStemmi'
import { StemmaSquadra } from './StemmaSquadra'

const { righe, rpc } = vi.hoisted(() => ({ righe: { stemmi: [] as unknown[] }, rpc: vi.fn() }))
vi.mock('../supabase', () => {
  const dati: Record<string, () => unknown> = {
    stemmi: () => righe.stemmi,
    squadre: () => [
      { id: 1, nome: 'Squadra Uno' },
      { id: 2, nome: 'Squadra Due' },
    ],
    utenti: () => [],
  }
  const from = (tabella: string) => {
    const r = Object.assign(Promise.resolve({ data: dati[tabella]!(), error: null }), {
      select: () => r,
      order: () => r,
      overrideTypes: () => r,
    })
    return r
  }
  return { supabase: { from, rpc } }
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  righe.stemmi = []
  rpc.mockReset()
})

function apri(altro: Partial<Utente>, pagina = '/altro/stemma') {
  const utente = { id: 'm', nome: 'Marta', squadra: null, triumvirato: false, admin: false }
  return render(
    <ContestoSessione value={{ stato: 'dentro', utente: { ...utente, ...altro } }}>
      <MemoryRouter initialEntries={[pagina]}>
        <FornitoreStemmi>
          <Routes>
            <Route path="altro/stemma/:squadra?" element={<StemmaSquadra />} />
          </Routes>
        </FornitoreStemmi>
      </MemoryRouter>
    </ContestoSessione>,
  )
}
const caricato = { squadra: 1, quando: 'a', colori: ['#aa0000', '#ffffff', '#440000'] }

test('il presidente cambia solo la sua squadra, anche se l’indirizzo ne chiede un’altra', async () => {
  apri({ squadra: { id: 1, nome: 'Squadra Uno' } }, '/altro/stemma/2')
  expect(await screen.findByRole('button', { name: 'Scegli un’immagine' })).toBeTruthy()
  expect(screen.getByText('Squadra Uno')).toBeTruthy()
  expect(screen.queryByLabelText('Squadra')).toBeNull()
})

test('l’admin sceglie la squadra', async () => {
  apri({ admin: true }, '/altro/stemma/2')
  const scelta = await screen.findByLabelText<HTMLSelectElement>('Squadra')
  expect(scelta.value).toBe('2')
})

test('uno stemma caricato si vede, si riusa e si toglie solo dopo la conferma', async () => {
  righe.stemmi = [caricato]
  rpc.mockResolvedValue({ data: 'AAAA', error: null })
  const primo = apri({ squadra: { id: 1, nome: 'Squadra Uno' } })
  await screen.findByRole('button', { name: 'Togli' })
  expect(primo.container.querySelector('img')?.src).toBe('data:image/png;base64,AAAA')
  primo.unmount()

  // La seconda volta l'immagine è già sul dispositivo.
  apri({ squadra: { id: 1, nome: 'Squadra Uno' } })
  fireEvent.click(await screen.findByRole('button', { name: 'Togli' }))
  expect(rpc.mock.calls).toEqual([['stemma_leggi', { p_squadra: 1 }]])
  righe.stemmi = []
  fireEvent.click(screen.getByRole('button', { name: 'Sì, togli' }))
  expect(await screen.findByText('Stemma tolto')).toBeTruthy()
  expect(rpc).toHaveBeenLastCalledWith('stemma_togli', { p_squadra: 1 })
  expect(screen.queryByRole('button', { name: 'Togli' })).toBeNull()
})
