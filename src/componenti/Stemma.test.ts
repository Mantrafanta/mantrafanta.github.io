import { expect, test } from 'vitest'
import { iniziali } from './Stemma'

test('le iniziali saltano sigle e anni', () => {
  expect(iniziali('Squadra Uno')).toBe('SU')
  expect(iniziali('Asd Alfa del Mare 2020')).toBe('AM')
  expect(iniziali('Alfa')).toBe('AL')
  expect(iniziali('AC')).toBe('AC')
  expect(iniziali('')).toBe('')
})
