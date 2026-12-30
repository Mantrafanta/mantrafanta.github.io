import { expect, test } from 'vitest'
import { contaSlot, postiLiberi, type Mantenuti } from './slot'

const LIMITI = {
  slot_ordinari: 8,
  slot_extra: 3,
  slot_u21_coppa: 1,
  triennali_max: 3,
  biennali_max: 5,
}
const conta = (m: Partial<Mantenuti>) =>
  contaSlot(LIMITI, { triennali: 0, biennali: 0, conferme: 0, estivi: 0, u21: 0, ...m })

test('5 contratti e 2 conferme lasciano 3 posti ordinari e 1 extra', () => {
  const c = conta({ triennali: 2, biennali: 3, conferme: 2 })
  expect(c).toMatchObject({ contratti: 5, totale: 7, massimo: 11, ordinari: 3, extra: 1 })
  expect(postiLiberi(c)).toBe('Restano 4 posti: 3 ordinari e 1 extra.')
})

test('acquisti estivi e U21 prendono prima gli slot ordinari, poi gli extra', () => {
  expect(conta({ biennali: 5, estivi: 2, u21: 2 })).toMatchObject({
    ordinari: 0,
    extra: 2,
    problemi: [],
  })
  expect(conta({ biennali: 5, estivi: 2, u21: 2, conferme: 3 }).problemi).toEqual([
    '12 giocatori, il massimo è 11',
  ])
})

test('ogni limite superato ha il suo messaggio', () => {
  expect(conta({ triennali: 4 }).problemi).toEqual(['4 contratti da 3 ANNI, il massimo è 3'])
  expect(conta({ biennali: 6 }).problemi).toEqual(['6 contratti da 2 ANNI, il massimo è 5'])
  expect(conta({ conferme: 4 }).problemi).toEqual(['4 conferme, il massimo è 3'])
})

test('chi ha vinto la Coppa ha un posto in più, solo per un U21', () => {
  const pieno = { triennali: 3, biennali: 5, conferme: 3 }
  expect(postiLiberi(conta({ ...pieno, coppa: true }))).toBe(
    'Resta 1 posto: 1 per un U21, dalla Coppa.',
  )
  expect(conta({ ...pieno, coppa: true, u21: 1 }).problemi).toEqual([])
  expect(conta({ ...pieno, coppa: true, estivi: 1 }).problemi).toHaveLength(1)
  expect(conta({ ...pieno, u21: 1 }).problemi).toHaveLength(1)
  expect(postiLiberi(conta(pieno))).toBe('Non restano posti.')
})
