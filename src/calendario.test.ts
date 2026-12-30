import { expect, test } from 'vitest'
import { contrattiAperti, dichiarazioniAperte, perCampo, type Calendario } from './calendario'

const stagione: Calendario = {
  anno: 2027,
  nome: '2027/28',
  stato: 'preparazione',
  asta_il: '2027-08-28',
  dichiarazioni_al: '2027-08-28T10:00:00+00:00',
  contratti_al: '2027-09-15',
  clausole_dal: null,
  coppa: null,
}

test('le dichiarazioni si inviano fino al termine, i contratti dal giorno dell’asta', () => {
  expect(perCampo(stagione.dichiarazioni_al!)).toBe('2027-08-28T12:00')
  expect(dichiarazioniAperte([stagione], new Date('2027-08-28T09:59:00Z'))).toBe(stagione)
  expect(dichiarazioniAperte([stagione], new Date('2027-08-28T10:00:00Z'))).toBeUndefined()
  expect(contrattiAperti([stagione], '2027-08-27')).toBeUndefined()
  expect(contrattiAperti([stagione], '2027-08-28')).toBe(stagione)
  expect(contrattiAperti([stagione], '2027-09-16')).toBeUndefined()
})
