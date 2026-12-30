import { expect, test, vi } from 'vitest'
import type { InApp } from './lista'
import type { SquadraNelFile } from './riconosci'
import {
  confrontaRose,
  NO,
  SI,
  type Proprieta,
  type Registrata,
  type SvincoloRegistrato,
} from './rose'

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
const confronta = (
  f: SquadraNelFile[],
  rose: Proprieta[],
  risposte: Record<string, number> = {},
  registrate: Registrata[] = [],
  svincoli: SvincoloRegistrato[] = [],
) => confrontaRose(f, { noti, squadre, rose, registrate, svincoli }, risposte)

test('se coincidono non c’è niente da fare, nemmeno per un prestito già noto', () => {
  const rose = [di(1, 1, 10), di(3, 1, 7, 2)]
  const uguali = {
    uguali: 2,
    errori: [],
    acquisti: [],
    prezzi: [],
    prestiti: [],
    casi: [],
    altrove: [],
  }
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

test('chi è in due squadre: è di chi lo ha pagato, in prestito dove costa 0', () => {
  const nuovo = file([['Bianchi', 0]], [['Bianchi', 5]])
  const aperto = confronta(nuovo, [])
  expect(aperto.acquisti).toMatchObject([{ squadra: { id: 2 }, prezzo: 5 }])
  expect(aperto.casi).toEqual([
    { chiave: 'prestito:2', tipo: 'prestito', nome: 'Bianchi', di: 'Due', a: 'Uno' },
  ])
  expect(aperto.prestiti).toEqual([])
  expect(confronta(nuovo, [], { 'prestito:2': 1 }).prestiti).toMatchObject([
    { giocatore: 2, di: 'Due', a: { id: 1 } },
  ])

  // Vale anche per chi era già in rosa.
  const noto = [di(2, 2, 5)]
  expect(confronta(nuovo, noto, { 'prestito:2': 1 })).toMatchObject({
    acquisti: [],
    prestiti: [{ giocatore: 2, a: { id: 1 } }],
    altrove: [],
  })
  const no = confronta(nuovo, noto, { 'prestito:2': 0 })
  expect(no.prestiti).toEqual([])
  expect(no.altrove).toMatchObject([
    { nota: 'Di Due, nel file è anche in Uno: prestito non registrato' },
  ])
})

test('se nell’app è già in prestito altrove, non se ne propone un altro', () => {
  const d = confronta(file([['Bianchi', 5]], [], [['Bianchi', 0]]), [di(2, 1, 5, 2)])
  expect(d.casi).toEqual([])
  expect(d.altrove).toMatchObject([{ nota: 'Di Uno, nel file è anche in Tre: da verificare' }])
})

test('un acquisto in due squadre, se il costo non chiarisce, lo decide l’admin', () => {
  const f = file([['Bianchi', 3]], [['Bianchi', 5]])
  const aperto = confronta(f, [])
  expect(aperto.acquisti).toEqual([])
  expect(aperto.casi).toMatchObject([
    { chiave: 'di:2', tipo: 'di_chi', offerte: [{ costo: 5 }, { costo: 3 }] },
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

test('chi cambia squadra o esce non si salva', () => {
  const rose = [di(1, 1, 10), di(5, 1, 3)]
  const d = confronta(file([], [['Rossi', 10]]), rose)
  expect(d.altrove.map((x) => x.nota)).toEqual([
    "Nell'app è di Uno, nel file di Due: trattativa o prestito da registrare",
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

test('la differenza spiegata da una trattativa registrata la collega', () => {
  const con = (x: Partial<Registrata>, prestito_al: string | null = null, da = 1) => [
    {
      id: 7,
      proponente: 1,
      altra: 2,
      stato: 'approvata',
      effetto_il: '2020-01-01',
      giocatori: [{ giocatore: 1, da, prestito_al }],
      ...x,
    } as Registrata,
  ]
  const passato = file([], [['Rossi', 10]])
  const nota = (f: SquadraNelFile[], rose: Proprieta[], r: Registrata[]) =>
    confronta(f, rose, {}, r).altrove
  const mio = [di(1, 1, 10)]
  expect(nota(passato, mio, con({ effetto_il: '2099-08-28' }))).toEqual([
    {
      chiave: 'passa:1:2',
      nome: 'Rossi',
      nota: 'Passa a Due dal 28 agosto 2099: trattativa conclusa',
      trattativa: 7,
    },
  ])
  expect(nota(passato, mio, con({ stato: 'proposta' }))).toMatchObject([
    { nota: 'Passa a Due con una trattativa ancora da approvare', trattativa: 7 },
  ])
  expect(nota(passato, mio, con({}, '2020-06-30'))).toMatchObject([
    { nota: 'Il prestito a Due è finito il 30 giugno 2020: controlla se Leghe è aggiornato' },
  ])
  // Nell'app è già passato, nel file no.
  expect(nota(passato, mio, con({}, null, 2))).toMatchObject([
    { nota: "Nell'app è arrivato da Due: controlla se Leghe è aggiornato", trattativa: 7 },
  ])
  // Una trattativa con un'altra squadra, o già superata, non spiega niente.
  for (const r of [con({ altra: 3 }), con({})])
    expect(nota(passato, mio, r)[0]!.trattativa).toBeUndefined()
})

test('un prestito già in una trattativa non si propone una seconda volta', () => {
  const f = file([['Rossi', 10]], [['Rossi', 0]])
  const trattativa = (id: number, da: number, prestito_al: string | null): Registrata => ({
    id,
    proponente: 1,
    altra: 2,
    stato: 'approvata',
    effetto_il: da === 1 ? '2099-01-01' : '2020-01-01',
    giocatori: [{ giocatore: 1, da, prestito_al }],
  })
  const noto = confronta(f, [di(1, 1, 10)], {}, [trattativa(7, 1, '2099-06-30')])
  expect(noto.casi).toEqual([])
  expect(noto.altrove).toMatchObject([
    { nota: 'In prestito a Due dal 1 gennaio 2099: trattativa conclusa', trattativa: 7 },
  ])
  // Comprato da Due e poi lasciato lì in prestito: la vendita da sola non lo dice.
  expect(confronta(f, [di(1, 1, 10)], {}, [trattativa(8, 2, null)]).casi).toMatchObject([
    { tipo: 'prestito' },
  ])
})

const svincolo = (
  stato: SvincoloRegistrato['stato'],
  giocatore: number,
  sostituto?: number,
): SvincoloRegistrato => ({
  id: 70,
  squadra: 1,
  stato,
  decisa_il: stato === 'approvata' ? '2026-12-20T10:00:00Z' : null,
  giocatori: [
    { giocatore, come: 'svincolo' },
    ...(sostituto ? [{ giocatore: sostituto, come: 'sostituto' as const }] : []),
  ],
})

test('chi manca è collegato al suo svincolo, o a quello da registrare', () => {
  const rose = [di(1, 1, 10), di(2, 1, 5)]
  const { altrove, acquisti } = confronta(
    file([['Gialli', 3]]),
    rose,
    {},
    [],
    [svincolo('inviata', 1, 5)],
  )
  expect(altrove).toMatchObject([
    { nome: 'Gialli', svincolo: 70 },
    { nome: 'Rossi', svincolo: 70 },
    { nome: 'Bianchi', svincola: 2 },
  ])
  // Il sostituto entra con lo svincolo, non come acquisto.
  expect(acquisti).toEqual([])
})

test('chi è svincolato ma è ancora nel file si chiede, e non diventa un acquisto da solo', () => {
  const prova = (risposte: Record<string, number> = {}, f = file([['Rossi', 10]])) =>
    confronta(f, [], risposte, [], [svincolo('approvata', 1)])
  expect(prova().casi).toEqual([
    {
      chiave: 'svincolato:1',
      tipo: 'svincolato',
      nome: 'Rossi',
      squadra: 'Uno',
      il: '20 dicembre 2026',
    },
  ])
  expect(prova().acquisti).toEqual([])
  expect(prova({ 'svincolato:1': NO }).altrove).toMatchObject([{ nome: 'Rossi', svincolo: 70 }])
  expect(prova({ 'svincolato:1': SI }).acquisti).toMatchObject([{ giocatore: 1, prezzo: 10 }])
  // Se lo prende un'altra squadra è un acquisto normale.
  const altra = prova({}, file([], [['Rossi', 8]]))
  expect([altra.casi, altra.acquisti.length]).toEqual([[], 1])
})
