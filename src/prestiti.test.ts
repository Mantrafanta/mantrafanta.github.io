import { expect, test } from 'vitest'
import { periodoStandard } from './prestiti'

test('la scadenza proposta è il prossimo 30 giugno', () => {
  expect(periodoStandard('2026-12-30')).toEqual({ dal: '2026-12-30', al: '2027-06-30' })
  expect(periodoStandard('2027-06-29').al).toBe('2027-06-30')
  expect(periodoStandard('2027-06-30').al).toBe('2028-06-30')
})
