import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App'
import { ContestoSessione, type Sessione } from './accesso/sessione'

const { auth, funzione } = vi.hoisted(() => ({
  auth: { signInWithPassword: vi.fn(), signOut: vi.fn() },
  funzione: vi.fn(),
}))
// Qui si provano menu e accesso: le pagine con i dati hanno le loro prove.
vi.mock('./pagine/Rose', () => ({ Rose: () => <h1>Rose</h1> }))
vi.mock('./pagine/Mercato', () => ({ Mercato: () => <h1>Mercato</h1> }))
vi.mock('./pagine/Bilanci', () => ({ Bilanci: () => <h1>Bilanci</h1> }))
vi.mock('./home', () => ({ leggiHome: () => new Promise(() => {}) }))
vi.mock('./supabase', () => ({ supabase: { auth, functions: { invoke: funzione } } }))

const DENTRO: Sessione = {
  stato: 'dentro',
  utente: {
    id: '1',
    nome: 'Marta',
    squadra: { id: 1, nome: 'Squadra Uno' },
    triumvirato: true,
    admin: false,
  },
}

function apri(indirizzo = '/', sessione = DENTRO) {
  render(
    <ContestoSessione value={sessione}>
      <MemoryRouter initialEntries={[indirizzo]}>
        <App />
      </MemoryRouter>
    </ContestoSessione>,
  )
}
const scrivi = (campo: string, valore: string) =>
  fireEvent.change(screen.getByLabelText(campo), { target: { value: valore } })
const premi = (nome: string) => fireEvent.click(screen.getByRole('button', { name: nome }))
const titolo = () => screen.getByRole('heading', { level: 1 }).textContent

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  auth.signInWithPassword.mockReset().mockResolvedValue({ error: null })
  auth.signOut.mockReset()
  funzione.mockReset()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test('le cinque voci del menu aprono la propria pagina', () => {
  apri()
  for (const voce of ['Rose', 'Mercato', 'Bilanci', 'Altro', 'Home']) {
    fireEvent.click(screen.getByRole('link', { name: voce }))
    expect(titolo()).toBe(voce === 'Home' ? 'Squadra Uno' : voce)
    expect(screen.getByRole('link', { name: voce }).getAttribute('aria-current')).toBe('page')
  }
})

test('un indirizzo sbagliato lo dice e riporta alla Home', () => {
  apri('/non-esiste')
  expect(titolo()).toBe('Pagina non trovata')
  fireEvent.click(screen.getByRole('link', { name: 'Torna alla Home' }))
  expect(titolo()).toBe('Squadra Uno')
})

test("senza rete compare l'avviso, che sparisce quando la rete torna", () => {
  const rete = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  apri()
  expect(screen.queryByText('Sei senza rete')).toBeNull()

  rete.mockReturnValue(false)
  act(() => void window.dispatchEvent(new Event('offline')))
  expect(screen.getByText('Sei senza rete')).toBeTruthy()

  rete.mockReturnValue(true)
  act(() => void window.dispatchEvent(new Event('online')))
  expect(screen.queryByText('Sei senza rete')).toBeNull()
})

test("senza accesso ogni pagina mostra solo l'ingresso", async () => {
  apri('/rose', { stato: 'fuori' })
  expect(titolo()).toBe('Bentornato')
  expect(screen.queryByRole('navigation')).toBeNull()

  auth.signInWithPassword.mockResolvedValue({ error: { code: 'invalid_credentials' } })
  scrivi('Email', 'marta@example.com')
  scrivi('Password', 'sbagliata')
  premi('Entra')
  expect(await screen.findByText('Email o password non corrette.')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Entra' })).toHaveProperty('disabled', false)
})

test('chi è sospeso non vede le pagine e può uscire', () => {
  apri('/rose', { stato: 'senza_accesso' })
  expect(titolo()).toBe('Accesso non attivo')
  premi('Esci')
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
})

test("se il profilo non si carica si può riprovare senza rifare l'accesso", () => {
  const riprova = vi.fn()
  apri('/', { stato: 'errore', riprova })
  premi('Riprova')
  expect(riprova).toHaveBeenCalledOnce()
})

test("dall'invito si sceglie la password e si entra", async () => {
  funzione.mockResolvedValue({
    data: {
      stato: 'valido',
      nome: 'Marta',
      email: 'marta@example.com',
      squadra: 'Squadra Uno',
      nuovo: true,
    },
  })
  apri('/invito/abc')
  expect(await screen.findByText('Ciao, Marta')).toBeTruthy()
  expect(funzione).toHaveBeenCalledWith('invito', { body: { codice: 'abc' } })

  scrivi('Scegli una password', 'corta')
  scrivi('Ripeti la password', 'corta')
  premi("Attiva l'account")
  expect(screen.getByText('Servono almeno 8 caratteri.')).toBeTruthy()

  scrivi('Scegli una password', 'prova-inventata')
  premi("Attiva l'account")
  expect(screen.getByText('Le due password non sono uguali.')).toBeTruthy()
  expect(funzione).toHaveBeenCalledOnce()

  funzione.mockResolvedValue({ data: { stato: 'attivato', email: 'marta@example.com' } })
  scrivi('Ripeti la password', 'prova-inventata')
  premi("Attiva l'account")
  expect(await screen.findByRole('heading', { name: 'Squadra Uno' })).toBeTruthy()
  expect(auth.signInWithPassword).toHaveBeenCalledWith({
    email: 'marta@example.com',
    password: 'prova-inventata',
  })
})

test.each([
  ['usato', 'Link già usato'],
  ['scaduto', 'Link scaduto'],
  ['annullato', 'Link sostituito'],
  ['sconosciuto', 'Link non valido'],
])('un invito %s spiega che cosa fare', async (stato, atteso) => {
  funzione.mockResolvedValue({ data: { stato } })
  apri('/invito/abc', { stato: 'fuori' })
  expect(await screen.findByRole('heading', { name: atteso })).toBeTruthy()
  expect(screen.getByRole('link', { name: "Vai all'accesso" })).toBeTruthy()
})

test("se l'invito non si carica per la rete si può riprovare", async () => {
  funzione.mockResolvedValueOnce({ data: null, error: new Error('rete') })
  apri('/invito/abc')
  await screen.findByText('Non riesco a collegarmi')
  funzione.mockResolvedValue({ data: { stato: 'scaduto' } })
  premi('Riprova')
  expect(await screen.findByText('Link scaduto')).toBeTruthy()
})
