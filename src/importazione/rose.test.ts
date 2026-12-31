import { expect, test, vi } from 'vitest'
import type { InApp } from './lista'
import type { SquadraNelFile } from './riconosci'
import { confrontaRose, giornoAcquisti, NO, SI, type Proprieta, type Registrata } from './rose'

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
  contratto_al: null,
  u21: null,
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
) => confrontaRose(f, { noti, squadre, rose, registrate, fvmGiugno: new Map() }, risposte)

test('se coincidono non c’è niente da fare, nemmeno per un prestito già noto', () => {
  const rose = [di(1, 1, 10), di(3, 1, 7, 2)]
  const uguali = {
    uguali: 2,
    errori: [],
    acquisti: [],
    uscite: [],
    prezzi: [],
    daRiportare: [],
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

test('costo diverso: vale sempre quello di Leghe, senza chiedere', () => {
  const d = confronta(file([['Rossi', 12]]), [di(1, 1, 10)])
  expect(d.casi).toEqual([])
  expect(d.uguali).toBe(0)
  expect(d.prezzi).toMatchObject([{ giocatore: 1, squadra: { id: 1 }, prima: 10, prezzo: 12 }])
})

test('il FVM di giugno di contratti e U21 resta, e si dice di riportarlo su Leghe', () => {
  const rose = [
    { ...di(1, 1, 30), contratto_al: '2029-06-30' },
    { ...di(2, 1, 20), u21: true },
    di(3, 1, 15), // senza contratto: che il prezzo sia uguale al FVM è un caso
    { ...di(4, 1, 9), contratto_al: '2029-06-30' }, // il prezzo non viene dal FVM di giugno
  ]
  const d = confrontaRose(
    file([
      ['Rossi', 10],
      ['Bianchi', 5],
      ["N'Verdi", 7],
      ['Neri A.', 8],
    ]),
    {
      noti,
      squadre,
      rose,
      registrate: [],
      fvmGiugno: new Map([1, 2, 3, 4].map((id, i) => [id, [30, 20, 15, 12][i]!])),
    },
    {},
  )
  expect(d.daRiportare).toMatchObject([
    { giocatore: 1, prima: 30, prezzo: 10 },
    { giocatore: 2, prima: 20, prezzo: 5 },
  ])
  expect(d.prezzi.map((x) => x.giocatore)).toEqual([3, 4])
})

test('il costo 0 di chi lo ha in prestito non cambia quello della proprietaria', () => {
  expect(confronta(file([], [['Rossi', 0]]), [di(1, 1, 10, 2)]).prezzi).toEqual([])
})

test('un nome solo simile si chiede, e intanto nessuno risulta mancante', () => {
  const f = file([['Neri', 4]])
  const aperto = confronta(f, [di(4, 1, 4)])
  expect(aperto.casi).toMatchObject([{ chiave: 'chi:1:Neri', candidati: [{ id: 4 }] }])
  expect(aperto.uscite).toEqual([])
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
    expect(confronta(passato, mio, {}, r).casi).toMatchObject([{ tipo: 'passato' }])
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

test('chi non è più nel file esce dalla rosa, se nessuna trattativa conclusa lo riguarda', () => {
  const rose = [di(1, 1, 10), di(2, 1, 5)]
  const { uscite, altrove } = confronta(file([]), rose, {}, [
    {
      id: 8,
      proponente: 1,
      altra: 2,
      stato: 'approvata',
      effetto_il: '2099-08-28',
      giocatori: [{ giocatore: 2, da: 1, prestito_al: null }],
    },
  ])
  expect(uscite).toMatchObject([{ giocatore: 1, nome: 'Rossi', squadra: { id: 1 } }])
  expect(altrove).toMatchObject([{ nome: 'Bianchi', trattativa: 8 }])
})

test('chi cambia squadra senza trattativa può essere stato svincolato e ricomprato', () => {
  const prova = (risposte: Record<string, number> = {}) =>
    confronta(file([], [['Rossi', 8]]), [di(1, 1, 10)], risposte)
  expect(prova().casi).toEqual([
    { chiave: 'passato:1', tipo: 'passato', nome: 'Rossi', da: 'Uno', a: 'Due' },
  ])
  expect([prova().uscite, prova().acquisti]).toEqual([[], []])
  const si = prova({ 'passato:1': SI })
  expect(si.uscite).toMatchObject([{ giocatore: 1, squadra: { id: 1 } }])
  expect(si.acquisti).toMatchObject([{ giocatore: 1, squadra: { id: 2 }, prezzo: 8 }])
  const no = prova({ 'passato:1': NO })
  expect([no.uscite, no.acquisti]).toEqual([[], []])
  expect(no.altrove).toMatchObject([{ nome: 'Rossi', chiave: 'passato:1' }])
})

test('dalla lista esce solo chi c’è e non ha squadra: chi manca resta in rosa', () => {
  const d = confrontaRose(
    file([['Rossi', 10]]),
    {
      noti,
      squadre,
      rose: [di(1, 1, 10), di(2, 1, 5), di(3, 1, 7)],
      registrate: [],
      fvmGiugno: new Map(),
    },
    {},
    [1, 2],
  )
  expect(d.uscite.map((u) => u.nome)).toEqual(['Bianchi'])
  expect(d.altrove.map((x) => x.nome)).toEqual(["N'Verdi"])
})

test('la data proposta è la chiusura del mercato solo se è finito da poco', () => {
  const s = { id: 1, nome: 'Inverno', dal: '2026-01-05', al: '2026-02-04' }
  expect(giornoAcquisti([s], '2026-02-06')).toBe('2026-02-04')
  expect(giornoAcquisti([s], '2026-02-01')).toBe('2026-02-01')
  expect(giornoAcquisti([s], '2026-03-10')).toBe('2026-03-10')
})
