import { expect, test } from 'vitest'
import { componi } from './budget'

const riga = (voce: string, attuale: number, previsto = attuale) => ({ voce, attuale, previsto })

test("l'esempio del regolamento dà 630", () => {
  const b = componi([
    riga('valore_rosa', 620),
    riga('residuo', 20),
    riga('gol', 15),
    riga('trattativa', 10),
    riga('nba', 5),
    riga('conferma', -40),
  ])
  expect(b.totale.attuale).toBe(630)
  expect(b.crediti.attuale).toBe(10)
})

test('le causali si raccolgono nelle voci e quelle senza movimenti non compaiono', () => {
  const b = componi([
    riga('valore_rosa', 100, 90),
    riga('gol', 20),
    riga('multa', -10),
    riga('trattativa', 0, 6),
  ])
  expect(b.voci.map((v) => [v.nome, v.attuale, v.previsto])).toEqual([
    ['Trattative', 0, 6],
    ['Bonus e malus', 10, 10],
  ])
  expect(b.totale).toEqual({ attuale: 110, previsto: 106 })
})

test('una squadra senza dati ha tutto a zero', () => {
  expect(componi([]).totale).toEqual({ attuale: 0, previsto: 0 })
})
