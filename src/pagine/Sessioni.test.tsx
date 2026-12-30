import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { StatoMercato } from '../componenti/StatoMercato'
import { situazione, stato, type SessioneMercato } from '../sessioni'
import { Sessioni } from './Sessioni'

const { rpc, archivio } = vi.hoisted(() => ({
  rpc: vi.fn(),
  archivio: { sessioni: [] as unknown[] },
}))
vi.mock('../supabase', () => ({
  supabase: {
    rpc,
    from: () => ({
      select: () => ({ order: () => Promise.resolve({ data: archivio.sessioni, error: null }) }),
    }),
  },
}))

const sessione = (id: number, nome: string, dal: string, al: string | null): SessioneMercato => ({
  id,
  nome,
  dal,
  al,
})
const ESTIVA = sessione(1, 'Mercato estivo', '2020-07-01', '2020-08-28')
const APERTA = sessione(2, 'Mercato invernale', '2020-12-22', null)
const FUTURA = sessione(3, 'Asta online', '2090-02-03', '2090-02-10')

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: 1, error: null })
  archivio.sessioni = [FUTURA, APERTA, ESTIVA]
})
afterEach(cleanup)

const apri = (pagina = <Sessioni />, triumvirato = true) =>
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra: null, triumvirato, admin: true },
      }}
    >
      <MemoryRouter>{pagina}</MemoryRouter>
    </ContestoSessione>,
  )
const premi = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))
const scrivi = (campo: string, valore: string) =>
  fireEvent.change(screen.getByLabelText(campo), { target: { value: valore } })

test('primo e ultimo giorno sono compresi, e senza ultimo giorno resta aperta', () => {
  expect(stato(ESTIVA, '2020-06-30')).toBe('in programma')
  expect(stato(ESTIVA, '2020-07-01')).toBe('aperta')
  expect(stato(ESTIVA, '2020-08-28')).toBe('aperta')
  expect(stato(ESTIVA, '2020-08-29')).toBe('chiusa')
  expect(stato(APERTA, '2099-01-01')).toBe('aperta')
  const dopo = sessione(4, 'Estivo', '2091-07-01', null)
  expect(situazione([dopo, FUTURA], '2030-01-01').prossima).toBe(FUTURA)
})

test('si vede se il mercato è aperto o quando riapre', () => {
  render(<StatoMercato sessioni={[FUTURA, APERTA, ESTIVA]} />)
  expect(screen.getByText('Mercato aperto')).toBeTruthy()
  expect(screen.getByText(/Mercato invernale, senza una data di chiusura/)).toBeTruthy()
  cleanup()
  render(<StatoMercato sessioni={[FUTURA, ESTIVA]} />)
  expect(screen.getByText('Mercato chiuso')).toBeTruthy()
  expect(screen.getByText('Riapre il 3 febbraio 2090 con Asta online.')).toBeTruthy()
})

test('la pagina è riservata al Triumvirato', () => {
  apri(<Sessioni />, false)
  expect(screen.getByText('Questa pagina è riservata al Triumvirato.')).toBeTruthy()
})

test('una sessione nuova si salva solo dopo la conferma', async () => {
  apri()
  await screen.findByText('Mercato aperto')
  premi('Nuova sessione')
  scrivi('Nome', 'Riparazione')
  scrivi('Primo giorno', '2090-03-01')
  premi('Continua')
  expect(screen.getByText('Mercato aperto dal 1 marzo 2090?')).toBeTruthy()
  expect(rpc).not.toHaveBeenCalled()
  premi('Sì, conferma')
  expect(await screen.findByText('Sessione salvata')).toBeTruthy()
  expect(rpc).toHaveBeenCalledWith('sessione_salva', {
    p_sessione: null,
    p_nome: 'Riparazione',
    p_dal: '2090-03-01',
    p_al: null,
  })
})

test('di una sessione iniziata si cambia solo l’ultimo giorno, e una finita non si tocca', async () => {
  apri()
  await screen.findByText('Mercato aperto')
  expect(screen.queryByRole('button', { name: 'Modifica Mercato estivo' })).toBeNull()
  premi('Modifica Mercato invernale')
  expect(screen.getByLabelText('Primo giorno')).toHaveProperty('disabled', true)
  expect(screen.queryByRole('button', { name: 'Elimina' })).toBeNull()
  premi('Annulla')
  premi('Modifica Asta online')
  premi('Elimina')
  premi('Sì, elimina')
  expect(await screen.findByText('Sessione eliminata')).toBeTruthy()
  expect(rpc).toHaveBeenCalledWith('sessione_elimina', { p_sessione: 3 })
})

test('se il database rifiuta, il motivo si legge e ciò che è scritto resta', async () => {
  const perche = 'In queste date c’è già un’altra sessione'
  rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: perche } })
  apri()
  await screen.findByText('Mercato aperto')
  premi('Nuova sessione')
  scrivi('Nome', 'Doppia')
  premi('Continua')
  premi('Sì, conferma')
  expect(await screen.findByText(perche)).toBeTruthy()
  premi('No, torna indietro')
  expect(screen.getByLabelText('Nome')).toHaveProperty('value', 'Doppia')
})
