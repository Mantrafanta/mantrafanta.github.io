import { expect, test } from 'vitest'
import { controllaConti, controllaRiacquisti, type Conclusa } from './controlli'

const LIMITI = { rosa_min: 23, rosa_max: 40, portieri_min: 2 }
const conti = (giocatori: number, portieri: number, crediti: number) => ({
  giocatori,
  portieri,
  crediti,
  valore: 600,
  budget: 600 + crediti,
})

test('dentro i limiti non c’è nessun avviso, nemmeno al limite esatto', () => {
  expect(controllaConti(conti(23, 2, 0), LIMITI, true)).toEqual([])
  expect(controllaConti(conti(40, 2, 0), LIMITI, true)).toEqual([])
})

test('ogni avviso su rosa e crediti cita la sua regola', () => {
  expect(controllaConti(conti(22, 1, -1), LIMITI, true)).toEqual([
    {
      titolo: 'Rosa fuori limite',
      testo: '22 giocatori, il minimo è 23. 1 portiere, il minimo è 2.',
      regola: '7 e 17',
    },
    {
      titolo: 'Crediti sotto zero',
      testo: 'Dopo lo scambio manca 1 credito.',
      regola: '11 e 17',
      grave: true,
    },
  ])
})

test('superare il massimo è permesso solo a mercato aperto', () => {
  const testo = (aperto: boolean) => controllaConti(conti(41, 3, 0), LIMITI, aperto)[0]!.testo
  expect(testo(true)).toContain('va sistemata entro la chiusura')
  expect(testo(false)).toBe('41 giocatori, il massimo è 40.')
})

test('il riacquisto è vietato solo a chi ha ceduto, nella stessa sessione estiva', () => {
  const estate = { id: 1, nome: 'Estate', dal: '2027-07-01', al: null }
  const concluse: Conclusa[] = [
    { id: 5, proponente: 1, altra: 2, sessione: 1, giocatori: [{ giocatore: 11, da: 1 }] },
  ]
  const verdi = [{ giocatore: 11, nome: 'Verdi' }]
  const uno = { id: 1, nome: 'Squadra Uno' }
  const prova = (squadra = uno, sessione: typeof estate | undefined = estate) =>
    controllaRiacquisti(squadra, verdi, concluse, sessione)
  expect(prova()).toMatchObject([{ titolo: 'Riacquisto vietato: Verdi', regola: '8' }])
  expect(prova({ id: 3, nome: 'Squadra Tre' })).toEqual([])
  expect(prova(uno, { ...estate, id: 2 })).toEqual([])
  expect(prova(uno, { ...estate, dal: '2026-12-22' })).toEqual([])
  expect(controllaRiacquisti(uno, verdi, concluse, undefined)).toEqual([])
})
