import { expect, test } from 'vitest'
import type { InRosa, Squadra } from './rose'
import { effetto, effettoProposto, riassunto, type Trattativa } from './trattative'

const giocatore = (nome: string, prezzo: number, reparto: InRosa['reparto'] = 'D') =>
  ({ nome, prezzo, reparto }) as InRosa
const importi = (attuale: number) => ({ attuale, previsto: attuale })
const squadra = {
  rosa: Array.from({ length: 23 }, () => giocatore('x', 1)),
  portieri: 2,
  valore: 600,
  budget: { rosa: importi(600), crediti: importi(8), totale: importi(608), voci: [] },
} as unknown as Squadra
const LIMITI = { rosa_min: 23, rosa_max: 40, portieri_min: 2 }

test('chi passa porta con sé il suo prezzo e i crediti si spostano', () => {
  const e = effetto(squadra, [giocatore('Verdi', 30)], [giocatore('Neri', 50)], 10, 0, LIMITI)
  expect(e.dopo).toEqual({ giocatori: 23, portieri: 2, valore: 620, crediti: -2, budget: 618 })
  expect(e.fuoriLimite).toEqual([])
  expect(e.riceve).toBe('Neri')
})

test('chi resta sotto i limiti è segnalato', () => {
  const e = effetto(squadra, [giocatore('Bianchi', 5, 'P')], [], 0, 12, LIMITI)
  expect(e.fuoriLimite).toEqual(['22 giocatori, il minimo è 23', '1 portiere, il minimo è 2'])
  expect(e.riceve).toBe('12 cr')
  expect(effetto(squadra, [], [], 0, 0, LIMITI).riceve).toBe('niente')
})

test('in estate si propone la data dell’asta, negli altri mesi oggi', () => {
  expect(effettoProposto('2027-08-28', '2027-07-01')).toBe('2027-08-28')
  expect(effettoProposto('2027-08-28', '2027-02-01')).toBe('2027-02-01')
  expect(effettoProposto(null, '2027-07-10')).toBe('2027-07-10')
})

test('ogni trattativa si riassume in una riga', () => {
  const t = (nomi: [string, number][], a = 0, b = 0) =>
    riassunto({
      proponente: 1,
      altra: 2,
      crediti_proponente: a,
      crediti_altra: b,
      giocatori: nomi.map(([nome, da], giocatore) => ({ nome, da, giocatore })),
    } as Trattativa)
  expect(t([])).toBe('Ancora vuota')
  expect(
    t(
      [
        ['Verdi', 1],
        ['Neri', 2],
      ],
      0,
      10,
    ),
  ).toBe('Verdi ⇄ Neri + 10 cr')
  expect(t([['Marroni', 1]], 0, 14)).toBe('Marroni per 14 cr')
  expect(t([['Marroni', 2]], 14)).toBe('Marroni per 14 cr')
  expect(t([['Gialli', 1]])).toBe('Gialli in cambio di niente')
})
