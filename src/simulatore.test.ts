import { afterEach, expect, test, vi } from 'vitest'
import type { Regole } from './dichiarazioni'
import {
  calcola,
  leggiProva,
  salvaProva,
  valida,
  type DatiSimulatore,
  type Simulabile,
} from './simulatore'

vi.mock('./supabase', () => ({ supabase: {} }))
afterEach(() => localStorage.clear())

const c = (giocatore: number, altro: Partial<Simulabile> = {}): Simulabile => ({
  giocatore,
  nome: `Giocatore ${giocatore}`,
  ruoli: ['A'],
  serie_a: null,
  prezzo: 10,
  contratto_anni: null,
  estivo: false,
  u21: false,
  conferma: 20,
  conferma_no: null,
  fvm_giugno: null,
  fvm_agosto: null,
  contratto_no: false,
  ...altro,
})
const candidati = [
  c(1, { contratto_anni: 2, conferma: null, conferma_no: 'È sotto contratto' }),
  c(2),
  c(3, { u21: true }),
  c(4, { conferma: null, conferma_no: 'Il suo contratto è scaduto', contratto_no: true }),
  c(5),
  c(6),
  c(7),
]
const regole = {
  slot_ordinari: 8,
  slot_extra: 3,
  slot_u21_coppa: 1,
  triennali_max: 1,
  biennali_max: 5,
} as Regole
const dati = { regole, candidati, coppa: false }

test('conta chi resta, quanto vale e quanto costano le conferme', () => {
  const r = calcola(dati, { come: { 2: 'conferma', 3: 'u21' }, contratti: { 2: 3 } })
  expect(r).toMatchObject({
    restano: 3,
    valore: 30,
    conferme: 1,
    costo: 20,
    contratti: 2,
    problemi: [],
  })
  expect(r.slot.totale).toBe(3)
})

test('applica i limiti della dichiarazione e quelli dei contratti nuovi', () => {
  const come = { 2: 'conferma', 5: 'conferma', 6: 'conferma', 7: 'conferma' } as const
  expect(calcola(dati, { come, contratti: { 2: 3, 5: 3 } }).problemi).toEqual([
    '4 conferme, il massimo è 3',
    '2 contratti da 3 ANNI, il massimo è 1',
  ])
})

test('le scelte non più possibili si perdono, le altre restano sul dispositivo', () => {
  const prova = {
    come: { 2: 'conferma', 4: 'conferma', 99: 'u21' },
    contratti: { 2: 2, 4: 3, 3: 2 },
  } as const
  expect(valida(prova, candidati)).toEqual({ come: { 2: 'conferma' }, contratti: { 2: 2 } })
  salvaProva(1, 2027, prova)
  const d = { ...dati, stagione: 2027 } as unknown as DatiSimulatore
  expect(leggiProva(1, d)).toEqual({ come: { 2: 'conferma' }, contratti: { 2: 2 } })
  expect(leggiProva(2, d)).toEqual({ come: {}, contratti: {} })
})
