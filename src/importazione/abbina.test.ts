import { expect, test } from 'vitest'
import { abbina, trovaSquadra, type DaAbbinare, type Noto } from './abbina'

const noto = (id: number, nome: string, altro: Partial<Noto> = {}): Noto => ({
  id,
  nome,
  reparto: 'D',
  serie_a: 'Alfa',
  ...altro,
})
const uno = (riga: DaAbbinare, ...noti: Noto[]) => abbina([riga], noti)[0]!

test('stesso id: è lui, anche se il nome cambia di poco', () => {
  const el = noto(1, 'El Azzouzi')
  expect(uno({ id: 1, nome: 'El Azzouzi O.' }, el)).toEqual({ stato: 'trovato', giocatore: el })
  expect(uno({ id: 1, nome: null }, el).stato).toBe('trovato')
})

test('stesso id con un nome del tutto diverso, o stesso nome con un altro id: chiede', () => {
  expect(uno({ id: 1, nome: 'Bianchi' }, noto(1, 'Rossi'))).toMatchObject({
    stato: 'da_verificare',
    perche: 'Stesso id, nome diverso',
  })
  expect(uno({ id: 2, nome: 'Rossi' }, noto(1, 'Rossi'))).toMatchObject({
    stato: 'da_verificare',
    perche: 'Stesso nome, id diverso',
  })
})

test('due omonimi presenti nel file con il proprio id sono due persone', () => {
  const righe = [
    { id: 1, nome: 'Rossi' },
    { id: 2, nome: 'Rossi' },
  ]
  expect(abbina(righe, [noto(1, 'Rossi')]).map((a) => a.stato)).toEqual(['trovato', 'nuovo'])
})

test('senza id: accenti, apostrofi, maiuscole e spazi non contano', () => {
  for (const [file, app] of [
    ['Ndicka', "N'Dicka"],
    ['ZE PEDRO', 'Zè Pedro'],
    ['Degea', 'De Gea'],
  ])
    expect(uno({ id: null, nome: file! }, noto(1, app!)).stato).toBe('trovato')
})

test('un nome solo simile si propone, ma non si abbina da solo', () => {
  expect(uno({ id: null, nome: 'Rossi' }, noto(1, 'Rossi A.'), noto(2, 'Bianchi'))).toMatchObject({
    stato: 'da_verificare',
    perche: 'Nome simile',
    candidati: [{ id: 1 }],
  })
  expect(uno({ id: null, nome: 'Rossini' }, noto(1, 'Rossi')).stato).toBe('nuovo')
})

test('tra omonimi decidono squadra e ruolo, se il file li ha', () => {
  const noti = [
    noto(1, 'Rossi'),
    noto(2, 'Rossi', { serie_a: 'Beta' }),
    noto(3, 'Rossi', { serie_a: 'Beta', reparto: 'A' }),
  ]
  const riga = { id: null, nome: 'Rossi' }
  expect(uno(riga, ...noti)).toMatchObject({ stato: 'da_verificare', candidati: noti })
  expect(uno({ ...riga, serie_a: 'beta', reparto: 'A' }, ...noti)).toMatchObject({
    giocatore: { id: 3 },
  })
  expect(uno({ ...riga, serie_a: 'Beta' }, ...noti)).toMatchObject({
    candidati: [{ id: 2 }, { id: 3 }],
  })
})

test('la squadra si riconosce da tutti i suoi nomi', () => {
  const squadre = [
    { id: 1, nomi: [{ nome: 'Atletico Prova F.C.' }, { nome: 'Atl. Prova' }] },
    { id: 2, nomi: [{ nome: 'Real Esempio' }] },
  ]
  expect(trovaSquadra('atl prova ', squadre)?.id).toBe(1)
  expect(trovaSquadra('Altra', squadre)).toBeUndefined()
})
