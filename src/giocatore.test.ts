import { expect, test, vi } from 'vitest'
import { siAggiorna } from './giocatore'

vi.mock('./supabase', () => ({ supabase: {} }))

test('il valore cambia il 1° giugno solo se il contratto non è in scadenza', () => {
  expect(siAggiorna('2027-06-30', new Date(2026, 11, 31))).toBe(false)
  expect(siAggiorna('2028-06-30', new Date(2026, 11, 31))).toBe(true)
  // A giugno il cambio di quest'anno c'è già stato: conta il prossimo.
  expect(siAggiorna('2028-06-30', new Date(2027, 5, 1))).toBe(false)
  expect(siAggiorna('2029-06-30', new Date(2027, 5, 1))).toBe(true)
})
