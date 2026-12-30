import { expect, test, vi } from 'vitest'
import { prevedi, type Futura } from './prevista'
import { componiSquadra, type DatiRose, type InRosa } from './rose'

vi.mock('./supabase', () => ({ supabase: {} }))

// Giocatori e squadre inventati.
const g = (giocatore: number, proprietaria: number, squadra = proprietaria) =>
  ({
    giocatore,
    nome: `G${giocatore}`,
    reparto: 'D',
    proprietaria,
    squadra,
    prezzo: giocatore,
    prestito_al: squadra === proprietaria ? null : '2099-06-30',
    contratto_al: '2100-06-30',
    contratto_anni: 3,
  }) as InRosa
const vedi = (rose: InRosa[], id: number, future: Futura[]) => {
  const limiti = { rosa_min: 0, rosa_max: 40, portieri_min: 0 }
  const squadre = [1, 2, 3].map((x) =>
    componiSquadra({ id: x, nome: `S${x}`, presidente: null }, rose, limiti),
  )
  return prevedi({ squadre, limiti } as DatiRose, squadre[id - 1]!, future)
}
const passa = (
  id: number,
  giocatore: number,
  da: number,
  a: number,
  prestito_al: string | null = null,
): Futura => ({
  id,
  proponente: da,
  altra: a,
  effetto_il: `2099-07-0${id}`,
  giocatori: [{ giocatore, da, prestito_al }],
})
const mosse = (x: { giocatore: number; mossa?: { tipo: string; trattativa: number } }[]) =>
  x.map((y) => [y.giocatore, y.mossa?.tipo, y.mossa?.trattativa])

test('chi è venduto porta via prezzo e perde il contratto; chi va in prestito resta di proprietà', () => {
  const rose = [g(10, 1), g(20, 1), g(30, 1)]
  const future = [passa(1, 10, 1, 2), passa(2, 20, 1, 2, '2100-06-30')]
  const { attuale, prevista } = vedi(rose, 1, future)
  expect(mosse(attuale.rosa)).toEqual([
    [10, 'In partenza', 1],
    [20, 'In partenza', 2],
    [30, undefined, undefined],
  ])
  expect(attuale.valore).toBe(60)
  expect(prevista.valore).toBe(50)
  expect(mosse(prevista.rosa)).toEqual([[30, undefined, undefined]])
  expect(mosse(prevista.partenze)).toEqual([
    [10, 'In partenza', 1],
    [20, 'In partenza', 2],
  ])
  expect(prevista.ceduti).toEqual([])
  const altra = vedi(rose, 2, future).prevista
  expect(altra.rosa).toMatchObject([
    {
      giocatore: 10,
      contratto_al: null,
      contratto_anni: null,
      prestito_al: null,
      mossa: { tipo: 'In arrivo' },
    },
    { giocatore: 20, prestito_al: '2100-06-30', contratto_al: '2100-06-30', contratto_anni: 3 },
  ])
  expect(altra.valore).toBe(10)
})

test('con più passaggi ogni squadra vede il suo', () => {
  const future = [passa(1, 10, 1, 2), passa(2, 10, 2, 3)]
  expect(mosse(vedi([g(10, 1)], 1, future).prevista.partenze)).toEqual([[10, 'In partenza', 1]])
  expect(mosse(vedi([g(10, 1)], 3, future).prevista.rosa)).toEqual([[10, 'In arrivo', 2]])
  // Chi è solo di passaggio non compare.
  const mezzo = vedi([g(10, 1)], 2, future).prevista
  expect([...mezzo.rosa, ...mezzo.partenze]).toEqual([])
})

test('chi è riscattato resta dov’è e cambia proprietaria', () => {
  const rose = [g(10, 1, 2)]
  const future = [passa(1, 10, 1, 2)]
  const compra = vedi(rose, 2, future)
  expect(mosse(compra.attuale.rosa)).toEqual([[10, undefined, undefined]])
  expect(mosse(compra.prevista.rosa)).toEqual([[10, 'Riscattato', 1]])
  expect(compra.prevista.valore).toBe(10)
  const vende = vedi(rose, 1, future)
  expect(mosse(vende.attuale.ceduti)).toEqual([[10, 'In partenza', 1]])
  expect(vende.prevista.ceduti).toEqual([])
  expect(vende.prevista.valore).toBe(0)
})
