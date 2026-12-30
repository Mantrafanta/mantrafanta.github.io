import { expect, test, vi } from 'vitest'
import type { InApp } from './lista'
import type { SquadraNelFile } from './riconosci'
import { confrontaRose, type Proprieta } from './rose'

vi.mock('../supabase', () => ({ supabase: {} }))

const squadre = [
  { id: 1, nome: 'Uno', nomi: [{ nome: 'Uno' }, { nome: 'Prima F.C.' }] },
  { id: 2, nome: 'Due', nomi: [{ nome: 'Due' }] },
  { id: 3, nome: 'Tre', nomi: [{ nome: 'Tre' }] },
]
const noti: InApp[] = ['Rossi', 'Bianchi', "N'Verdi", 'Neri A.', 'Gialli'].map((nome, i) => ({
  id: i + 1,
  nome,
  reparto: 'C',
  ruoli: ['C'],
  serie_a: 'Alfa',
}))
const di = (
  giocatore: number,
  proprietaria: number,
  prezzo: number,
  squadra = proprietaria,
): Proprieta => ({
  giocatore,
  nome: noti[giocatore - 1]!.nome,
  proprietaria,
  squadra,
  prezzo,
})
type Righe = [string, number][]
const file = (uno: Righe, due: Righe = [], tre: Righe = []): SquadraNelFile[] =>
  Object.entries({ 'prima fc': uno, Due: due, Tre: tre }).map(([nome, r]) => ({
    nome,
    giocatori: r.map(([n, costo]) => ({ id: null, nome: n, costo })),
  }))
const confronta = (f: SquadraNelFile[], rose: Proprieta[], risposte: Record<string, number> = {}) =>
  confrontaRose(f, { noti, squadre, rose }, risposte)

test('se coincidono non c’è niente da fare, nemmeno per un prestito già noto', () => {
  const rose = [di(1, 1, 10), di(3, 1, 7, 2)]
  const uguali = { uguali: 2, errori: [], acquisti: [], prezzi: [], casi: [], altrove: [] }
  expect(
    confronta(
      file(
        [
          ['Rossi', 10],
          ['Nverdi', 7],
        ],
        [['NVerdi', 0]],
      ),
      rose,
    ),
  ).toEqual(uguali)
  expect(confronta(file([['Rossi', 10]], [['Nverdi', 0]]), rose)).toEqual(uguali)
})

test('chi non ha squadra è un acquisto, con il costo del file', () => {
  const d = confronta(file([['Rossi', 10]], [['Bianchi', 5]]), [di(1, 1, 10)])
  expect(d.acquisti).toMatchObject([{ giocatore: 2, squadra: { id: 2 }, prezzo: 5 }])
  expect(d.casi).toEqual([])
})

test('un acquisto in due squadre: si propone chi ha pagato, ma decide l’admin', () => {
  const f = file([['Bianchi', 0]], [['Bianchi', 5]])
  const aperto = confronta(f, [])
  expect(aperto.acquisti).toEqual([])
  expect(aperto.casi).toMatchObject([
    { chiave: 'di:2', tipo: 'di_chi', offerte: [{ costo: 5 }, { costo: 0 }] },
  ])
  const risolto = confronta(f, [], { 'di:2': 2 })
  expect(risolto.acquisti).toMatchObject([{ squadra: { id: 2 }, prezzo: 5 }])
  expect(risolto.altrove).toMatchObject([{ nota: 'È anche in Uno: prestito da registrare' }])
})

test('prezzo diverso: si salva solo se si sceglie quello del file', () => {
  const f = file([['Rossi', 12]])
  const scegli = (r: Record<string, number>) => confronta(f, [di(1, 1, 10)], r)
  expect(scegli({}).casi).toMatchObject([{ chiave: 'prezzo:1', nellApp: 10, nelFile: 12 }])
  expect(scegli({ 'prezzo:1': 10 }).prezzi).toEqual([])
  expect(scegli({ 'prezzo:1': 12 }).prezzi).toEqual([
    { giocatore: 1, squadra: 1, prima: 10, prezzo: 12 },
  ])
})

test('chi cambia squadra, va in prestito o esce non si salva', () => {
  const rose = [di(1, 1, 10), di(2, 1, 5), di(5, 1, 3)]
  const d = confronta(
    file(
      [['Bianchi', 5]],
      [
        ['Rossi', 10],
        ['Bianchi', 0],
      ],
    ),
    rose,
  )
  expect(d.altrove.map((x) => x.nota)).toEqual([
    'Di Uno, nel file è anche in Due: prestito da registrare',
    "Nell'app è di Uno, nel file di Due: trattativa da registrare",
    "Nell'app è di Uno, nel file non c'è: svincolo da registrare",
  ])
  expect(d.acquisti.length + d.prezzi.length).toBe(0)
})

test('un nome solo simile si chiede, e intanto nessuno risulta mancante', () => {
  const f = file([['Neri', 4]])
  const aperto = confronta(f, [di(4, 1, 4)])
  expect(aperto.casi).toMatchObject([{ chiave: 'chi:1:Neri', candidati: [{ id: 4 }] }])
  expect(aperto.altrove).toEqual([])
  expect(confronta(f, [di(4, 1, 4)], { 'chi:1:Neri': 4 }).uguali).toBe(1)
})

test('squadre e giocatori sconosciuti fermano il caricamento', () => {
  const d = confronta(
    [...file([['Mai Visto', 1]]).slice(0, 2), { nome: 'Quarta', giocatori: [] }],
    [],
  )
  expect(d.errori).toEqual([
    'Quarta: squadra non riconosciuta. Aggiungi il nome in Parametri',
    'Tre non è nel file',
    "Mai Visto (Uno) non è nell'app: carica prima la lista calciatori",
  ])
})
