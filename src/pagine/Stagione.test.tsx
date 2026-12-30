import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { DatiStagione, VoceFase } from '../stagione'
import { Stagione } from './Stagione'

const { chiama } = vi.hoisted(() => ({ chiama: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))

const voce = (altro: Partial<VoceFase>): VoceFase => ({
  voce: 'gol_gennaio',
  titolo: 'Gol della prima parte',
  chi: 'admin',
  fatto: false,
  nota: null,
  indispensabile: false,
  eccezione: null,
  ...altro,
})
const fase = (nome: string, chiusa_il: string | null) => ({
  fase: nome,
  nome: `Fase ${nome}`,
  quando: 'Dal 1° gennaio',
  dal: '2027-01-01',
  chiusa_il,
})
const dati = (altro: Partial<DatiStagione> = {}): DatiStagione => ({
  stagione: 2026,
  nome: '2026/27',
  attuale: 'gennaio',
  fasi: [fase('dicembre', '2027-01-02'), fase('gennaio', null), fase('febbraio', null)],
  riapribile: true,
  voci: [voce({}), voce({ voce: 'limiti', titolo: 'Rose nei limiti', fatto: true })],
  effetti: [],
  ...altro,
})
let stato: DatiStagione

beforeEach(() => {
  stato = dati()
  chiama
    .mockReset()
    .mockImplementation(async (f: string) => (f === 'stagione_leggi' ? stato : null))
})
afterEach(cleanup)

const apri = (ruoli = { triumvirato: true, admin: true }) =>
  render(
    <ContestoSessione
      value={{ stato: 'dentro', utente: { id: 'm', nome: 'Marta', squadra: null, ...ruoli } }}
    >
      <MemoryRouter>
        <Stagione />
      </MemoryRouter>
    </ContestoSessione>,
  )

test('un presidente non la apre', () => {
  apri({ triumvirato: false, admin: false })
  screen.getByText(/riservata a Triumvirato e admin/)
  expect(chiama).not.toHaveBeenCalled()
})

test('con voci aperte non si chiude, e si vede dove metterle a posto', async () => {
  apri()
  const chiudi = await screen.findByRole('button', { name: 'Chiudi la fase: manca 1 voce' })
  expect(chiudi).toHaveProperty('disabled', true)
  expect(screen.getByRole('link', { name: 'Apri Dati da Leghe' }).getAttribute('href')).toBe(
    '/altro/dati-leghe',
  )
})

test('una voce si segna a posto con un motivo', async () => {
  apri()
  fireEvent.click(await screen.findByRole('button', { name: 'Segna a posto' }))
  fireEvent.change(screen.getByLabelText('Perché va bene così?'), {
    target: { value: 'Non serve' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Sì, è a posto' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('fase_eccezione', {
      p_stagione: 2026,
      p_fase: 'gennaio',
      p_voce: 'gol_gennaio',
      p_motivo: 'Non serve',
    }),
  )
})

test('ciò che è indispensabile non si segna a mano', async () => {
  stato = dati({ voci: [voce({ indispensabile: true })] })
  apri()
  await screen.findByText(/i conti della stagione nuova sarebbero sbagliati/)
  expect(screen.queryByRole('button', { name: 'Segna a posto' })).toBeNull()
})

test('con tutto a posto si chiude in due tocchi', async () => {
  stato = dati({ voci: [voce({ fatto: true })] })
  apri()
  fireEvent.click(await screen.findByRole('button', { name: 'Chiudi la fase' }))
  screen.getByText(/Si passa a «Fase febbraio»/)
  fireEvent.click(screen.getByRole('button', { name: 'Sì, conferma per tutti' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('fase_chiudi', { p_stagione: 2026, p_fase: 'gennaio' }),
  )
})

test('l’admin vede la lista ma non chiude e non segna', async () => {
  stato = dati({ voci: [voce({}), voce({ voce: 'nba', titolo: 'NBA', chi: 'triumvirato' })] })
  apri({ triumvirato: false, admin: true })
  await screen.findByText('La fase la chiude il Triumvirato.')
  screen.getByText('Se ne occupa il Triumvirato.')
  expect(screen.queryByRole('button', { name: /Chiudi|Segna|Riapri/ })).toBeNull()
})
