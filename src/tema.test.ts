import { expect, test } from 'vitest'
import { leggiTema, scegliTema } from './tema'

test('il tema scelto resta e la barra del telefono lo segue', () => {
  document.head.innerHTML = `<meta name="theme-color" media="(prefers-color-scheme: light)">
    <meta name="theme-color" media="(prefers-color-scheme: dark)">`
  const barre = () => [...document.querySelectorAll<HTMLMetaElement>('meta')].map((m) => m.content)
  scegliTema('scuro')
  expect(leggiTema()).toBe('scuro')
  expect(document.documentElement.dataset.tema).toBe('scuro')
  expect(new Set(barre()).size).toBe(1)
  scegliTema('auto')
  expect(leggiTema()).toBe('auto')
  expect(document.documentElement.dataset.tema).toBeUndefined()
  expect(new Set(barre()).size).toBe(2)
})
