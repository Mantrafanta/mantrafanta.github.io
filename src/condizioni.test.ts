import { expect, test } from 'vitest'
import { dettaglioCondizione, titoloCondizione, type Condizione } from './condizioni'

const vuota: Condizione = {
  tipo: 'certa',
  giocatore: null,
  paga: 2,
  importo: 6,
  massimo: null,
  scadenza: '2027-01-31',
  testo: null,
  dal: null,
  fino_al: null,
}

test('i cinque esempi delle specifiche si leggono in una riga', () => {
  const t = (c: Partial<Condizione>) => titoloCondizione({ ...vuota, ...c })
  expect(t({})).toBe('6 cr')
  expect(t({ tipo: 'evento', importo: 1, testo: 'presenza', massimo: 11 })).toBe(
    '1 cr per ogni presenza, massimo 11',
  )
  expect(t({ tipo: 'soglia', importo: 3, testo: 'fa 30 presenze' })).toBe('3 cr se fa 30 presenze')
  expect(t({ tipo: 'soglia', importo: 4, testo: 'non raggiunge 9 gol' })).toBe(
    '4 cr se non raggiunge 9 gol',
  )
  expect(t({ tipo: 'libera', testo: 'Accordo a parte' })).toBe('Accordo a parte')
})

test('il dettaglio dice di chi, quando e chi paga', () => {
  const d = (c: Partial<Condizione>) =>
    dettaglioCondizione({ ...vuota, ...c }, [{ giocatore: 11, nome: 'Verdi' }], () => 'Real Prova')
  expect(d({ giocatore: 11 })).toBe('Verdi, il 31 gennaio 2027, paga Real Prova')
  expect(d({ tipo: 'soglia' })).toBe('entro il 31 gennaio 2027, paga Real Prova')
  expect(d({ tipo: 'riscatto' })).toBe('entro il 31 gennaio 2027, spetta a Real Prova')
  expect(d({ tipo: 'recompra', scadenza: null })).toBe(
    'entro una settimana prima dell’asta principale, spetta a Real Prova',
  )
  expect(d({ tipo: 'libera', paga: null, scadenza: null })).toBe('')
})
