import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { creditiDaDati, daRiportare, type DatiLeghe as Dati } from '../datiLeghe'
import { DatiLeghe } from './DatiLeghe'

const { leggi, chiama, oggi } = vi.hoisted(() => ({
  leggi: vi.fn(),
  chiama: vi.fn(),
  oggi: vi.fn(),
}))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))
vi.mock('../datiLeghe', async (vero) => ({ ...(await vero<object>()), leggiDatiLeghe: leggi }))
vi.mock('../prestiti', async (vero) => ({ ...(await vero<object>()), oggi }))

// Squadre e numeri inventati.
const movimento = (squadra: number, data: string, causale: string, importo: number) => ({
  squadra,
  data,
  causale,
  importo,
  operazione: null,
})
const dati = (altro: Partial<Dati> = {}): Dati => ({
  stagione: { anno: 2026, nome: '2026/27' },
  squadre: [
    { id: 1, nome: 'Atletico Esempio' },
    { id: 2, nome: 'Real Prova' },
  ],
  file: [
    { momento: 'giugno', squadra: 1, gol: 50, posizione: 2, pareggiate: 8, perse: 11 },
    { momento: 'giugno', squadra: 2, gol: 46, posizione: 1, pareggiate: 12, perse: 9 },
  ],
  confermati: [],
  crediti: [],
  obiettivi: [{ squadra: 2, obiettivo: 5 }],
  movimenti: [movimento(1, '2026-12-22', 'gol', 20)],
  parametri: new Map([
    ['bonus_gol', 1],
    ['gettone_costo', 5],
    ['gettoni_max', 2],
    ['dirigenza_1', 80],
    ['dirigenza_malus_percento', 200],
  ]),
  ...altro,
})

beforeEach(() => {
  chiama.mockReset().mockResolvedValue(null)
  oggi.mockReturnValue('2027-06-10')
  leggi.mockReset().mockResolvedValue(dati())
})
afterEach(cleanup)

const apri = () =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra: null, triumvirato: false, admin: true },
      }}
    >
      <MemoryRouter>
        <DatiLeghe />
      </MemoryRouter>
    </ContestoSessione>,
  )
const di = async (squadra: string) => within(await screen.findByRole('group', { name: squadra }))
const scrivi = (campo: HTMLElement, value: string) => fireEvent.change(campo, { target: { value } })

test('i gol di giugno sono il totale meno quelli già accreditati', () => {
  const n = { squadra: 1, gol: 50, posizione: 2, pareggiate: 8, perse: 11, gettoni: 2 }
  expect(creditiDaDati(dati(), { ...n, obiettivo: 1 })).toEqual({
    gol: 30,
    dirigenza: -160,
    gettoni: -10,
  })
  expect(creditiDaDati(dati(), { ...n, obiettivo: 2 }).dirigenza).toBe(0)
})

test('a giugno si riporta ciò che è successo dopo la lettura di gennaio', () => {
  const d = dati({
    crediti: [{ momento: 'gennaio', squadra: 1, crediti: 3, letti_il: '2027-02-05' }],
    movimenti: [
      movimento(1, '2026-12-22', 'gol', 20),
      movimento(1, '2027-02-05', 'multa', -10),
      movimento(1, '2027-06-08', 'gol', 30),
      movimento(1, '2027-06-08', 'coppa', 5),
      movimento(2, '2027-06-08', 'coppa', 10),
    ],
  })
  expect(daRiportare(d, 'giugno', 1)).toEqual([
    ['gol', 30],
    ['coppa', 5],
  ])
  expect(daRiportare({ ...d, crediti: [] }, 'giugno', 1)).toContainEqual(['multa', -10])
})

test('la griglia parte dal file; a mano gettoni e obiettivo, poi si controlla e si conferma', async () => {
  apri()
  const uno = await di('Atletico Esempio')
  expect(uno.getByLabelText('Gol fatti')).toHaveProperty('value', '50')
  expect((await di('Real Prova')).getByLabelText('Obiettivo')).toHaveProperty('disabled', true)
  scrivi(uno.getByLabelText('Gettoni usati'), '2')
  scrivi(uno.getByLabelText('Obiettivo'), '1')
  scrivi((await di('Real Prova')).getByLabelText('Gettoni usati'), '0')
  fireEvent.click(screen.getByRole('button', { name: 'Controlla i crediti' }))
  screen.getByText('gol +30, dirigenza −160, gettoni −10')
  screen.getByText('−140')
  expect(chiama).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Conferma' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('dati_leghe_conferma', {
      p_momento: 'giugno',
      p_data: '2027-06-10',
      p_squadre: [
        {
          squadra: 1,
          gol: 50,
          posizione: 2,
          pareggiate: 8,
          perse: 11,
          gettoni: 2,
          obiettivo: 1,
        },
        {
          squadra: 2,
          gol: 46,
          posizione: 1,
          pareggiate: 12,
          perse: 9,
          gettoni: 0,
          obiettivo: 5,
        },
      ],
    }),
  )
})

test('prima della conferma i crediti di giugno non si scrivono', async () => {
  apri()
  await di('Real Prova')
  expect(screen.queryByRole('button', { name: 'Salva i crediti' })).toBeNull()
})

test('a gennaio servono solo i gol e i crediti, anche negativi', async () => {
  oggi.mockReturnValue('2027-02-06')
  apri()
  await screen.findByText('Manca il file della classifica')
  expect(screen.queryByLabelText('Gettoni usati')).toBeNull()
  scrivi(screen.getByRole('spinbutton', { name: 'Atletico Esempio' }), '-3')
  scrivi(screen.getByRole('spinbutton', { name: 'Real Prova' }), '12')
  fireEvent.click(screen.getByRole('button', { name: 'Salva i crediti' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('crediti_leghe_salva', {
      p_momento: 'gennaio',
      p_letti_il: '2027-02-06',
      p_crediti: [
        { squadra: 1, crediti: -3 },
        { squadra: 2, crediti: 12 },
      ],
    }),
  )
})

test('una conferma si annulla con un motivo', async () => {
  const c = { momento: 'giugno' as const, a_mano: false, data: '2027-06-08', gettoni: 0 }
  leggi.mockResolvedValue(
    dati({ confermati: dati().file.map((f) => ({ ...f, ...c, obiettivo: null })) }),
  )
  apri()
  fireEvent.click(await screen.findByRole('button', { name: 'Annulla la conferma' }))
  scrivi(screen.getByLabelText('Che cosa c’è da correggere?'), 'Un gettone in più')
  fireEvent.click(screen.getByRole('button', { name: 'Sì, annulla' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('dati_leghe_annulla', {
      p_momento: 'giugno',
      p_motivo: 'Un gettone in più',
    }),
  )
})
