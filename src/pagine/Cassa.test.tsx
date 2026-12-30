import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import type { DatiCassa, Pagamento } from '../cassa'
import { Cassa } from './Cassa'

const { leggi, chiama } = vi.hoisted(() => ({ leggi: vi.fn(), chiama: vi.fn() }))
vi.mock('../supabase', () => ({ supabase: {} }))
vi.mock('../dati', async (vero) => ({ ...(await vero<object>()), chiama }))
vi.mock('../cassa', async (vero) => ({ ...(await vero<object>()), leggiCassa: leggi }))
vi.mock('../prestiti', () => ({ oggi: () => '2026-09-10' }))

const pagamento = (id: number, altro: Partial<Pagamento>): Pagamento => ({
  id,
  stagione: 2026,
  squadra: 1,
  data: '2026-09-05',
  tipo: 'versamento',
  importo: 4000,
  nota: null,
  corregge: null,
  autore: 'Marta',
  ...altro,
})
const ulmi = (squadra: number, stagione = 2026) =>
  ({ stagione, squadra, voce: 'ulmi', quanti: 1, importo: -100 }) as const
const dati = (altro: Partial<DatiCassa> = {}): DatiCassa => ({
  stagione: { anno: 2026, nome: '2026/27' },
  squadre: [
    { id: 1, nome: 'Atletico Esempio' },
    { id: 2, nome: 'Real Prova' },
  ],
  quota: 4000,
  conti: [
    ulmi(1),
    ulmi(2),
    { stagione: 2026, squadra: 2, voce: 'aste', quanti: 4, importo: -4000 },
  ],
  pagamenti: [pagamento(1, {})],
  asteDaClassifica: false,
  ...altro,
})

beforeEach(() => {
  chiama.mockReset().mockResolvedValue(null)
  leggi.mockReset().mockResolvedValue(dati())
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
      <Cassa />
    </ContestoSessione>,
  )
/** Il testo del browser separa importo e simbolo con uno spazio che non va a capo. */
const riga = async (nome: string) =>
  (await screen.findByText(nome, { selector: 'summary strong' })).closest('details')!
const testo = (e: Element) => e.textContent!.replaceAll('\u00a0', ' ')

test('chi non è admin vede i conti di tutti ma non registra niente', async () => {
  apri(false)
  expect(testo(await riga('Atletico Esempio'))).toContain('+39 €in credito')
  const prova = testo(await riga('Real Prova'))
  expect(prova).toContain('Dovuto 41 €, versato 0 €')
  expect(prova).toContain('−41 €da pagare')
  expect(prova).toContain('4 aste−40 €')
  expect(screen.queryByRole('button')).toBeNull()
})

test('ciò che resta dalle stagioni prima si porta avanti', async () => {
  leggi.mockResolvedValue(
    dati({
      conti: [ulmi(1), ulmi(1, 2025)],
      pagamenti: [pagamento(1, { stagione: 2025, importo: 1050 })],
    }),
  )
  apri(false)
  const mia = testo(await riga('Atletico Esempio'))
  expect(mia).toContain('Dalle stagioni prima+9,50 €')
  expect(mia).toContain('Dovuto 1 €, versato 0 €')
  expect(mia).toContain('+8,50 €in credito')
})

test('l’admin registra lo stesso versamento per più squadre, in centesimi', async () => {
  apri()
  await riga('Real Prova')
  const quali = screen.getByRole('group', { name: 'Quali squadre' })
  fireEvent.change(screen.getByLabelText('Euro a squadra'), { target: { value: '40.10' } })
  for (const nome of [/Atletico/, /Real/]) fireEvent.click(within(quali).getByLabelText(nome))
  fireEvent.click(screen.getByRole('button', { name: 'Registra' }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('cassa_registra', {
      p_tipo: 'versamento',
      p_squadre: [1, 2],
      p_importo: 4010,
      p_data: '2026-09-10',
      p_nota: '',
    }),
  )
})

test('un pagamento sbagliato si corregge con un motivo', async () => {
  apri()
  const mia = within(await riga('Atletico Esempio'))
  fireEvent.click(mia.getByRole('button', { name: 'Correggi', hidden: true }))
  fireEvent.change(mia.getByLabelText('Perché è sbagliato?'), { target: { value: 'Doppio' } })
  fireEvent.click(mia.getByRole('button', { name: 'Annulla il pagamento', hidden: true }))
  await waitFor(() =>
    expect(chiama).toHaveBeenCalledWith('cassa_correggi', { p_pagamento: 1, p_motivo: 'Doppio' }),
  )
})

test('chi paga le aste si indica solo se la classifica scorsa non è nell’app', async () => {
  leggi.mockResolvedValue(dati({ conti: [ulmi(1), ulmi(2)] }))
  apri()
  await screen.findByText('Non si sa ancora chi paga le aste')
  const paganti = screen.getByRole('group', { name: 'Le ultime 1 della classifica scorsa' })
  fireEvent.click(within(paganti).getByLabelText(/Real/))
  fireEvent.click(screen.getByRole('button', { name: 'Salva' }))
  await waitFor(() => expect(chiama).toHaveBeenCalledWith('aste_paganti_salva', { p_squadre: [2] }))
  cleanup()
  leggi.mockResolvedValue(dati({ asteDaClassifica: true }))
  apri()
  await riga('Real Prova')
  expect(screen.queryByText('Chi paga le aste')).toBeNull()
})
