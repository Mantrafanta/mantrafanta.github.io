import { expect, test } from 'vitest'
import { corrisponde } from './cerca'
import { eta } from './giocatore'

test('accenti, maiuscole, apostrofi e ordine non contano', () => {
  expect(corrisponde("N'Dìcka E.", 'NDICKA')).toBe(true)
  expect(corrisponde('Højlund', 'hojlund')).toBe(true)
  expect(corrisponde('Marroni Jo.', 'jo marr')).toBe(true)
  expect(corrisponde('Marroni Jo.', 'marroni la')).toBe(false)
})

test("l'età cambia il giorno del compleanno", () => {
  expect(eta('2004-08-20', new Date(2026, 7, 19))).toBe(21)
  expect(eta('2004-08-20', new Date(2026, 7, 20))).toBe(22)
})
