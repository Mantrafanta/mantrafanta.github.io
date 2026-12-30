import { expect, test } from 'vitest'
import { classificaDa, giornateComplete, type Partita } from './calendario'

const partita = (giornata: number, casa: string, risultato: string, fuori: string): Partita => {
  const [golCasa, golFuori] = risultato.split('-').map(Number) as [number, number]
  return { giornata, casa, fuori, golCasa, golFuori, puntiCasa: 66 + golCasa, puntiFuori: 66 }
}
const partite = [
  partita(1, 'Uno', '3-1', 'Due'),
  partita(1, 'Tre', '1-1', 'Quattro'),
  partita(2, 'Due', '2-0', 'Tre'),
  partita(2, 'Quattro', '0-4', 'Uno'),
  partita(3, 'Uno', '0-1', 'Tre'),
]

test('conta solo le giornate con tutti i risultati', () => {
  expect(giornateComplete(partite, 2)).toBe(2)
  expect(giornateComplete([], 2)).toBe(0)
  expect(giornateComplete([], 0)).toBe(0)
})

test('la classifica si ferma alla giornata scelta', () => {
  const righe = (g: number) =>
    classificaDa(partite, g).map((r) => [
      r.posizione,
      r.squadra,
      r.giocate,
      r.vinte,
      r.pareggiate,
      r.perse,
      r.gol,
    ])
  expect(righe(1)).toEqual([
    [1, 'Uno', 1, 1, 0, 0, 3],
    [2, 'Tre', 1, 0, 1, 0, 1],
    [3, 'Quattro', 1, 0, 1, 0, 1],
    [4, 'Due', 1, 0, 0, 1, 1],
  ])
  expect(righe(2)[0]).toEqual([1, 'Uno', 2, 2, 0, 0, 7])
  expect(righe(2)[1]).toEqual([2, 'Due', 2, 1, 0, 1, 3])
})
