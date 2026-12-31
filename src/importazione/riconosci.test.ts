import type { Foglio } from './file'
import { expect, test } from 'vitest'
import type { Cella } from './file'
import { leggiRuoli, riconosci } from './riconosci'

const TITOLI_LISTA = [
  '#',
  'Nome',
  'Fuori lista',
  'Sq.',
  'R.',
  'R.MANTRA',
  'MV',
  'FVM/1000',
  'Costo',
]
const ROSSI: Cella[] = [11, 'Rossi A.', null, 'Alfa', 'C', 'T/A', new Date(), 120, 30]
const BIANCHI: Cella[] = [12, 'Bianchi', '*', 'Beta', 'P', 'Por', 6.1, '8', null]
const lista = (...righe: Cella[][]) => riconosci([[TITOLI_LISTA, ...righe]])

const rose = (...righe: Cella[][]) =>
  riconosci([[['Squadra Uno ', 'costo', null, 'Squadra Due', 'costo'], ...righe]])

test('la lista calciatori: ruoli, numeri e fuori lista', () => {
  expect(lista(ROSSI, BIANCHI, [null, null])).toEqual({
    tipo: 'lista',
    errori: [],
    avvisi: [],
    giocatori: [
      {
        id: 11,
        nome: 'Rossi A.',
        reparto: 'C',
        ruoli: ['T', 'A'],
        serie_a: 'Alfa',
        fvm: 120,
        fuoriLista: false,
      },
      {
        id: 12,
        nome: 'Bianchi',
        reparto: 'P',
        ruoli: ['POR'],
        serie_a: 'Beta',
        fvm: 8,
        fuoriLista: true,
      },
    ],
  })
})

test('il listone di Fantacalcio: conta il FVM Mantra, non quello classico', () => {
  const letto = riconosci([
    [
      ['Quotazioni Fantacalcio'],
      ['Id', 'R', 'RM', 'Nome', 'Squadra', 'Qt.A', 'FVM', 'FVM M'],
      [11, 'C', 'W;A', 'Rossi A.', 'Alfa', 9, 100, 140],
    ],
  ])
  expect(letto).toMatchObject({ tipo: 'lista', giocatori: [{ ruoli: ['W', 'A'], fvm: 140 }] })
})

test('una colonna mancante è indicata per nome', () => {
  const senza = (nome: string) => TITOLI_LISTA.map((t) => (t === nome ? 'altro' : t))
  expect(() => riconosci([[senza('FVM/1000'), ROSSI]])).toThrow('manca la colonna «FVM/1000»')
  expect(() => riconosci([[['Pos', 'Squadra', 'G', 'V', 'P', 'Gf']]])).toThrow(
    'Sembra il file Classifica, ma manca la colonna «N»',
  )
  const letto = riconosci([[['Squadra Uno', 'costo', null, 'Squadra Due', 'prezzo']]])
  expect(letto.errori).toContain('Squadra Due: manca la colonna «costo»')
})

test('ogni valore sbagliato della lista è indicato con la sua riga', () => {
  const con = (posto: number, valore: Cella) => ROSSI.map((c, i) => (i === posto ? valore : c))
  const errori = (riga: Cella[]) => lista(riga).errori
  expect(errori(con(0, 'x'))).toEqual(['Riga 2, Rossi A.: id: «x» non è valido'])
  expect(errori(con(5, 'T/X'))[0]).toContain('ruoli Mantra: «T/X»')
  expect(errori(con(5, 'Por'))[0]).toContain('ruoli Mantra')
  expect(errori(con(7, null))[0]).toContain('FVM: manca')
  expect(errori(con(7, 7.12))[0]).toContain('FVM: «7.12»')
  expect(errori(con(7, new Date()))[0]).toContain('una data o un orario')
  expect(lista().errori).toEqual(['Il file non contiene giocatori'])
})

test('nella lista una riga identica si unisce, un id con dati diversi blocca', () => {
  expect(lista(ROSSI, ROSSI)).toMatchObject({ errori: [], avvisi: [expect.any(String)] })
  expect(lista(ROSSI, [11, ...BIANCHI.slice(1)]).errori).toHaveLength(1)
})

test('i ruoli scritti in modi diversi diventano uguali', () => {
  expect(leggiRuoli('T/A')).toEqual(['T', 'A'])
  expect(leggiRuoli('W;A')).toEqual(['W', 'A'])
  expect(leggiRuoli('Pc')).toEqual(['PC'])
  expect(leggiRuoli('')).toBeNull()
})

test("le rose dell'export di Leghe, con blocchi di lunghezza diversa", () => {
  const letto = rose(
    ['Rossi A.', 10, null, 'Verdi', 7],
    ["N'Dicka", 5, null, 'totale', 7],
    ['totale', 15],
  )
  expect(letto).toEqual({
    tipo: 'rose',
    errori: [],
    avvisi: [],
    squadre: [
      {
        nome: 'Squadra Uno',
        giocatori: [
          { id: null, nome: 'Rossi A.', costo: 10 },
          { id: null, nome: "N'Dicka", costo: 5 },
        ],
      },
      { nome: 'Squadra Due', giocatori: [{ id: null, nome: 'Verdi', costo: 7 }] },
    ],
  })
})

test('chi è in due squadre non è un errore: può essere un prestito', () => {
  const letto = rose(["N'Dicka", 10, null, 'Ndicka', 0], ['totale', 10, null, 'totale', 0])
  expect(letto.errori).toEqual([])
  expect(letto.avvisi).toEqual([])
})

test('rose incomplete o con i conti sbagliati', () => {
  expect(
    rose(['Rossi A.', 10, null, 'Verdi', 7], ['totale', 11, null, 'Neri', null]).errori,
  ).toEqual([
    'Riga 3, Squadra Due, Neri, costo: manca',
    'Squadra Due: manca la riga «totale», il file può essere incompleto',
    'Squadra Uno: la somma dei costi è 10, ma il totale del file è 11',
  ])
  expect(rose(['Rossi A.', 10, null, 'totale', 0], ['Rossi A.', 4], ['totale', 14]).errori).toEqual(
    ['Squadra Uno: Rossi A. compare due volte, con costi 10 e 4'],
  )
})

test('le rose nel formato per FantAsta hanno gli id', () => {
  const letto = riconosci([
    [
      ['$', '$', '$'],
      ['11', '10', 'Squadra Uno'],
      ['$', '$', '$'],
      [12, 0, 'Squadra Due'],
    ],
  ])
  expect(letto).toMatchObject({
    tipo: 'rose',
    errori: [],
    squadre: [
      { nome: 'Squadra Uno', giocatori: [{ id: 11, nome: null, costo: 10 }] },
      { nome: 'Squadra Due', giocatori: [{ id: 12, nome: null, costo: 0 }] },
    ],
  })
})

test('classifica e calendario', () => {
  const classifica = [
    ['Classifica di prova'],
    ['Pos', 'Squadra', '', 'G', 'V', 'N', 'P', 'Gf', 'Gs'],
    [1, 'Squadra Uno ', '', 14, 9, 2, 3, 32, 18],
  ]
  expect(riconosci([classifica])).toMatchObject({
    tipo: 'classifica',
    errori: [],
    squadre: [
      { posizione: 1, squadra: 'Squadra Uno', giocate: 14, pareggiate: 2, perse: 3, gol: 32 },
    ],
  })
})

test('dal calendario legge le partite giocate, con le giornate affiancate', () => {
  const calendario: Foglio = [
    ['Calendario di prova'],
    ['1ª Giornata lega', '', '3ª Giornata serie a', '', '', '', '2ª Giornata lega'],
    ['Uno', 72.5, 66, 'Due', '2-1', '', 'Due', 0, 0, 'Uno', '-'],
  ]
  expect(riconosci([calendario])).toEqual({
    tipo: 'calendario',
    errori: [],
    avvisi: [],
    perGiornata: 1,
    partite: [
      {
        giornata: 1,
        casa: 'Uno',
        fuori: 'Due',
        golCasa: 2,
        golFuori: 1,
        puntiCasa: 72.5,
        puntiFuori: 66,
      },
    ],
  })
  const guasto = calendario.map((r, i) => (i === 2 ? r.with(4, '2-') : r))
  expect(riconosci([guasto]).errori).toEqual(['Riga 3, 1ª giornata, risultato: «2-» non è valido'])
})

test('un file di altro tipo non è riconosciuto', () => {
  expect(() =>
    riconosci([
      [
        ['Spesa', 'Euro'],
        ['Pane', 2],
      ],
      [],
    ]),
  ).toThrow('Non riconosco')
})

test('la lista della Lega contiene anche le rose, con squadra e costo', () => {
  const titoli = [...TITOLI_LISTA, 'FantaSquadra']
  const letto = riconosci([[titoli, [...ROSSI, 'Squadra Uno'], [...BIANCHI, null]]])
  expect(letto).toMatchObject({
    tipo: 'lista',
    rose: {
      squadre: [{ nome: 'Squadra Uno', giocatori: [{ id: 11, nome: 'Rossi A.', costo: 30 }] }],
      presenti: [11, 12],
      errori: [],
    },
  })
  const senzaCosto = riconosci([[titoli, [...BIANCHI, 'Squadra Uno']]])
  expect(senzaCosto).toMatchObject({
    errori: [],
    rose: { errori: ['Riga 2, Bianchi, costo: manca'] },
  })
  expect(riconosci([[titoli, [...ROSSI, null]]])).not.toHaveProperty('rose')
})
