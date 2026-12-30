import { expect, test, vi } from 'vitest'
import { controllaClassifica, type DatiClassifica } from './classifica'
import type { InClassifica } from './riconosci'

vi.mock('../supabase', () => ({ supabase: {} }))

const dati: Pick<DatiClassifica, 'squadre' | 'giornate' | 'precedente'> = {
  squadre: [
    { id: 1, nome: 'Uno', nomi: [{ nome: 'Uno' }] },
    { id: 2, nome: 'Due', nomi: [{ nome: 'Due' }, { nome: 'Due F.C.' }] },
  ],
  giornate: 36,
  precedente: [],
}
const riga = (altro: Partial<InClassifica> = {}): InClassifica => ({
  posizione: 1,
  squadra: 'Uno',
  giocate: 14,
  vinte: 5,
  pareggiate: 5,
  perse: 4,
  gol: 20,
  ...altro,
})
const due = (altro: Partial<InClassifica> = {}) =>
  riga({ posizione: 2, squadra: 'due fc', vinte: 4, perse: 5, gol: 18, ...altro })
const errori = (righe: InClassifica[], altro: Partial<typeof dati> = {}) =>
  controllaClassifica(righe, { ...dati, ...altro }).errori

test('una classifica in ordine: squadre riconosciute, campionato non finito', () => {
  const c = controllaClassifica([riga(), due()], dati)
  expect(c).toMatchObject({ errori: [], giocate: 14, finita: false })
  expect(c.righe.map((r) => [r.squadra, r.nome, r.gol])).toEqual([
    [1, 'Uno', 20],
    [2, 'Due', 18],
  ])
  expect(controllaClassifica([riga(), due()], { ...dati, giornate: 14 }).finita).toBe(true)
})

test('squadre mancanti, ripetute o sconosciute', () => {
  expect(errori([riga()])).toEqual(['Due non è nel file'])
  expect(errori([riga(), due({ squadra: 'Uno' })])).toEqual([
    'Uno compare due volte',
    'Due non è nel file',
  ])
  expect(errori([riga(), due({ squadra: 'Altra' })])[0]).toContain(
    'Altra: squadra non riconosciuta',
  )
})

test('posizioni e giornate che non tornano', () => {
  expect(errori([riga(), due({ posizione: 1 })])[0]).toContain(
    'Le posizioni devono andare da 1 a 2',
  )
  expect(errori([riga({ vinte: 6 }), due()])[0]).toContain('fanno 15')
  expect(errori([riga(), due({ giocate: 13, vinte: 3 })])).toEqual([
    'Le squadre non hanno giocato lo stesso numero di giornate',
  ])
  expect(errori([riga(), due({ vinte: 5, perse: 4 })])).toEqual([
    'Vittorie, pareggi e sconfitte delle squadre non tornano tra loro',
  ])
  expect(errori([riga(), due()], { giornate: 10 })[0]).toContain('il campionato ne ha 10')
})

test("una classifica più vecchia dell'ultima è bloccata", () => {
  const prima = (giocate: number, gol: number) => ({
    precedente: [{ squadra: 1, giocate, gol }],
  })
  expect(errori([riga(), due()], prima(14, 20))).toEqual([])
  expect(errori([riga(), due()], prima(15, 20))[0]).toContain('più vecchia')
  expect(errori([riga(), due()], prima(14, 21))[0]).toContain('più vecchia')
})
