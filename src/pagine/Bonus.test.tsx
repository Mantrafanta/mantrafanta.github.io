import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { DatiBonus, Movimento } from '../bonus'
import { Bonus } from './Bonus'

const { leggi, chiama } = vi.hoisted(() => ({ leggi: vi.fn(), chiama: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))
vi.mock('../bonus', async (vero) => ({ ...(await vero<object>()), leggiBonus: leggi }))
vi.mock('../prestiti', async (vero) => ({ ...(await vero<object>()), oggi: () => '2027-05-20' }))

// Squadre inventate.
const movimento = (altro: Partial<Movimento>): Movimento => ({
  id: 1,
  squadra: 1,
  data: '2027-03-01',
  causale: 'multa',
  voce: 'uscita_gruppo',
  descrizione: 'Uscita dal gruppo WhatsApp: lite',
  importo: -5,
  operazione: null,
  corregge: null,
  autore: 'Marta',
  ...altro,
})
const dati = (movimenti: Movimento[]): DatiBonus => ({
  stagione: { anno: 2026, nome: '2026/27' },
  squadre: [
    { id: 1, nome: 'Atletico Esempio' },
    { id: 2, nome: 'Real Prova' },
  ],
  importi: { coppa_vittoria: 10, uscita_gruppo: 5, ulmi_formazione: 10 },
  movimenti,
})

beforeEach(() => {
  chiama.mockReset().mockResolvedValue(null)
  leggi.mockReset().mockResolvedValue(dati([movimento({})]))
})
afterEach(cleanup)

const apri = (admin = true) =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra: null, triumvirato: true, admin },
      }}
    >
      <MemoryRouter>
        <Bonus />
      </MemoryRouter>
    </ContestoSessione>,
  )
const scegli = async (voce: string) =>
  fireEvent.change(await screen.findByLabelText('Voce'), { target: { value: voce } })
const scrivi = (campo: string, testo: string) =>
  fireEvent.change(screen.getByLabelText(campo), { target: { value: testo } })

test('la pagina è dell’admin', () => {
  apri(false)
  screen.getByText(/riservata all'admin/)
})

test('una voce ripetuta è segnalata e la multa raddoppia', async () => {
  apri()
  await scegli('uscita_gruppo')
  screen.getByText('−10 cr')
  screen.getByText('−5 cr')
  expect(screen.queryByText('C’è già in questa stagione')).toBeNull()
  fireEvent.click(screen.getByLabelText(/Atletico Esempio/))
  screen.getByText('C’è già in questa stagione')
  scrivi('Motivo', 'Di nuovo')
  fireEvent.click(screen.getByRole('button', { name: 'Registra ancora' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('bonus_inserisci', {
      p_voce: 'uscita_gruppo',
      p_squadre: [1],
      p_importo: null,
      p_data: '2027-05-20',
      p_motivo: 'Di nuovo',
    }),
  )
  await screen.findByText('Registrato')
})

test('una multa corretta non conta più; quelle senza voce si riconoscono dal nome', async () => {
  leggi.mockResolvedValue(
    dati([
      movimento({ id: 3, voce: null, descrizione: 'Formazione ULMI non inserita', importo: -10 }),
      movimento({ id: 2, voce: null, descrizione: 'Correzione: errore', importo: 5, corregge: 1 }),
      movimento({}),
    ]),
  )
  apri()
  await scegli('uscita_gruppo')
  expect(screen.getAllByText('−5 cr')).toHaveLength(2)
  await scegli('ulmi_formazione')
  fireEvent.click(screen.getByLabelText(/Atletico Esempio/))
  screen.getByText('C’è già in questa stagione')
  expect(screen.getAllByRole('button', { name: 'Correggi' })).toHaveLength(1)
})

test('una rettifica può togliere crediti a più squadre', async () => {
  apri()
  await scegli('rettifica')
  scrivi('Che cosa fai', '-1')
  scrivi('Crediti', '7')
  fireEvent.click(screen.getByLabelText('Atletico Esempio'))
  fireEvent.click(screen.getByLabelText('Real Prova'))
  scrivi('Motivo', 'Conteggio sbagliato')
  fireEvent.click(screen.getByRole('button', { name: 'Registra' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith(
      'bonus_inserisci',
      expect.objectContaining({ p_squadre: [1, 2], p_importo: -7 }),
    ),
  )
})

test('un errore si corregge con un movimento contrario', async () => {
  apri()
  fireEvent.click(await screen.findByRole('button', { name: 'Correggi' }))
  screen.getByText(/Aggiunge un movimento contrario, \+5 cr/)
  scrivi('Perché è sbagliato?', 'Non era uscito')
  fireEvent.click(screen.getByRole('button', { name: 'Annulla il movimento' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('movimento_correggi', {
      p_movimento: 1,
      p_motivo: 'Non era uscito',
    }),
  )
})
