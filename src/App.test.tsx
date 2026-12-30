import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App'

function apri(indirizzo = '/') {
  render(
    <MemoryRouter initialEntries={[indirizzo]}>
      <App />
    </MemoryRouter>,
  )
}
const titolo = () => screen.getByRole('heading', { level: 1 }).textContent

beforeEach(() => void vi.spyOn(window, 'scrollTo').mockImplementation(() => {}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test('le cinque voci del menu aprono la propria pagina', () => {
  apri()
  for (const voce of ['Rose', 'Mercato', 'Bilanci', 'Altro', 'Home']) {
    fireEvent.click(screen.getByRole('link', { name: voce }))
    expect(titolo()).toBe(voce)
    expect(screen.getByRole('link', { name: voce }).getAttribute('aria-current')).toBe('page')
  }
})

test('un indirizzo sbagliato lo dice e riporta alla Home', () => {
  apri('/non-esiste')
  expect(titolo()).toBe('Pagina non trovata')
  fireEvent.click(screen.getByRole('link', { name: 'Torna alla Home' }))
  expect(titolo()).toBe('Home')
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
