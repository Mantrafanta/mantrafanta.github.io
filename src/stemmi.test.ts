import { expect, test } from 'vitest'
import { coloriDi, riquadro, togliSfondo } from './stemmi'

const COLORI: Record<string, number[]> = {
  b: [255, 255, 255, 255],
  r: [200, 20, 20, 255],
  n: [20, 20, 30, 255],
  '.': [0, 0, 0, 0],
}
const immagine = (...righe: string[]) => ({
  punti: new Uint8ClampedArray(righe.flatMap((r) => [...r].flatMap((c) => COLORI[c]!))),
  larghezza: righe[0]!.length,
  altezza: righe.length,
})
const trasparenti = (p: Uint8ClampedArray, larghezza: number) =>
  Array.from({ length: p.length / 4 / larghezza }, (_, y) =>
    Array.from({ length: larghezza }, (_, x) => (p[(y * larghezza + x) * 4 + 3] ? '#' : '.')).join(
      '',
    ),
  )

test('lo sfondo bianco si toglie, il bianco dentro lo stemma resta', () => {
  const i = immagine('bbbbb', 'brrrb', 'brbrb', 'brrrb', 'bbbbb')
  togliSfondo(i.punti, 5, 5)
  expect(trasparenti(i.punti, 5)).toEqual(['.....', '.###.', '.###.', '.###.', '.....'])
  expect(riquadro(i.punti, 5, 5)).toEqual({ x: 1, y: 1, larghezza: 3, altezza: 3 })
})

test('un’immagine che riempie gli angoli non si tocca', () => {
  const i = immagine('rbb', 'bbb', 'bbb')
  togliSfondo(i.punti, 3, 3)
  expect(trasparenti(i.punti, 3)).toEqual(['###', '###', '###'])
})

test('un’immagine tutta trasparente non ha niente da mostrare', () => {
  expect(riquadro(immagine('..', '..').punti, 2, 2)).toBeUndefined()
})

test('i colori della maglia vengono dallo stemma e la fascia è sempre scura', () => {
  expect(coloriDi(immagine('rrr', 'rnn', '...').punti)).toEqual(['#c81414', '#14141e', '#14141e'])
  // Con un colore solo, l'altro lo contrasta.
  const [fondo, segno, fascia] = coloriDi(immagine('bb').punti)
  expect([fondo, segno, fascia]).toEqual(['#ffffff', '#1b1f24', '#1b1f24'])
})
