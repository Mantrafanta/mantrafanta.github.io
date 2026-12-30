import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ContestoSessione } from '../accesso/sessione'
import { Utenti } from './Utenti'

const { rpc, elenco } = vi.hoisted(() => ({ rpc: vi.fn(), elenco: { squadre: [] as unknown[] } }))
vi.mock('../supabase', () => ({
  supabase: {
    rpc,
    from: () => ({
      select: () => ({ order: () => Promise.resolve({ data: elenco.squadre, error: null }) }),
    }),
  },
}))

const MARTA = {
  id: 'm',
  nome: 'Marta',
  email: 'marta@example.com',
  squadra: 1,
  triumvirato: true,
  admin: true,
  sospeso: false,
  ultimo_accesso: '2026-12-30T10:00:00Z',
}
const PAOLO = {
  id: 7,
  nome: 'Paolo',
  email: 'paolo@example.com',
  squadra: null,
  triumvirato: false,
  admin: false,
  scade_il: '2027-01-06T10:00:00Z',
  scaduto: false,
}
const CODICE = 'a'.repeat(48)
let risposte: Record<string, unknown>

beforeEach(() => {
  elenco.squadre = [
    { id: 1, nome: 'Squadra Uno' },
    { id: 2, nome: 'Squadra Due' },
  ]
  risposte = { accessi_elenco: { data: { utenti: [MARTA], inviti: [PAOLO] }, error: null } }
  rpc
    .mockReset()
    .mockImplementation((funzione: string) =>
      Promise.resolve(risposte[funzione] ?? { data: null, error: null }),
    )
})
afterEach(cleanup)

function apri(admin = true) {
  render(
    <ContestoSessione
      value={{
        stato: 'dentro',
        utente: { id: 'm', nome: 'Marta', squadra: null, triumvirato: true, admin },
      }}
    >
      <MemoryRouter>
        <Utenti />
      </MemoryRouter>
    </ContestoSessione>,
  )
}
const riga = (testo: string) => screen.getByText(testo).closest('li')!

test("chi non è admin non vede niente e non chiede l'elenco", () => {
  apri(false)
  expect(screen.getByText("Questa pagina è riservata all'admin.")).toBeTruthy()
  expect(rpc).not.toHaveBeenCalled()
})

test('elenca utenti e inviti e avvisa se il Triumvirato non è completo', async () => {
  apri()
  expect(await screen.findByText('2 squadre, 1 accesso attivo')).toBeTruthy()
  expect(screen.getByText('Nel Triumvirato: 1 su 3')).toBeTruthy()
  expect(screen.getByText('Ultimo accesso: 30 dicembre 2026')).toBeTruthy()
  expect(screen.getByText('Scade il 6 gennaio 2027')).toBeTruthy()
})

test('un nuovo utente produce il link da mandare', async () => {
  risposte.invito_crea = { data: CODICE, error: null }
  apri()
  fireEvent.click(await screen.findByRole('button', { name: 'Nuovo utente' }))
  const modulo = screen.getByRole('button', { name: 'Crea il link di invito' }).closest('form')!
  const campi = within(modulo)
  // La squadra già assegnata si vede, ma non si può scegliere.
  expect(campi.getByRole('option', { name: 'Squadra Uno (Marta)' })).toHaveProperty(
    'disabled',
    true,
  )
  fireEvent.change(campi.getByLabelText('Nome'), { target: { value: ' Luca ' } })
  fireEvent.change(campi.getByLabelText('Email'), { target: { value: 'luca@example.com' } })
  fireEvent.change(campi.getByLabelText('Squadra'), { target: { value: '2' } })
  fireEvent.click(campi.getByLabelText(/Triumvirato/))
  fireEvent.submit(modulo)

  const link = await screen.findByLabelText('Link per Luca')
  expect((link as HTMLInputElement).value).toMatch(new RegExp(`#/invito/${CODICE}$`))
  expect(screen.getByRole('link', { name: 'Manda su WhatsApp' }).getAttribute('href')).toContain(
    encodeURIComponent(`#/invito/${CODICE}`),
  )
  expect(rpc).toHaveBeenCalledWith('invito_crea', {
    p_nome: 'Luca',
    p_email: 'luca@example.com',
    p_squadra: 2,
    p_triumvirato: true,
    p_admin: false,
  })
})

test('il motivo di un rifiuto si legge accanto ai pulsanti', async () => {
  risposte.utente_modifica = {
    data: null,
    error: { code: 'P0001', message: 'Deve restare almeno un admin attivo' },
  }
  apri()
  await screen.findByText('2 squadre, 1 accesso attivo')
  fireEvent.click(within(riga('marta@example.com')).getByText("Sospendi l'accesso"))
  expect(
    await within(riga('marta@example.com')).findByText('Deve restare almeno un admin attivo'),
  ).toBeTruthy()
  expect(rpc).toHaveBeenCalledWith('utente_modifica', {
    p_utente: 'm',
    p_nome: 'Marta',
    p_squadra: 1,
    p_triumvirato: true,
    p_admin: true,
    p_sospeso: true,
  })
})

test("se l'elenco non si carica si può riprovare", async () => {
  const buona = risposte.accessi_elenco
  risposte.accessi_elenco = { data: null, error: { message: 'Failed to fetch' } }
  apri()
  await screen.findByText('Non è andata a buon fine. Controlla la rete e riprova.')
  risposte.accessi_elenco = buona
  fireEvent.click(screen.getByRole('button', { name: 'Riprova' }))
  expect(await screen.findByText('2 squadre, 1 accesso attivo')).toBeTruthy()
})
