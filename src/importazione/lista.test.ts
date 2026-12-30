import { expect, test, vi } from 'vitest'
import { confrontaLista, type InApp } from './lista'
import type { NellaLista } from './riconosci'

vi.mock('../supabase', () => ({ supabase: {} }))

const app = (id: number, nome: string, altro: Partial<InApp> = {}): InApp => ({
  id,
  nome,
  reparto: 'C',
  ruoli: ['T', 'A'],
  serie_a: 'Alfa',
  ...altro,
})
const file = (id: number, nome: string, altro: Partial<NellaLista> = {}): NellaLista => ({
  ...app(id, nome),
  fvm: 10,
  fuoriLista: false,
  ...altro,
})

test('nuovi, modificati, usciti e uguali', () => {
  const d = confrontaLista(
    [
      file(1, 'Uguale', { ruoli: ['A', 'T'] }),
      file(2, 'Cambia B.', { serie_a: 'Beta', ruoli: ['T'] }),
      file(3, 'Asterisco', { fuoriLista: true }),
      file(4, 'Nuovo'),
    ],
    [
      app(1, 'Uguale'),
      app(2, 'Cambia'),
      app(3, 'Asterisco'),
      app(5, 'Assente'),
      app(6, 'Già fuori', { serie_a: null }),
    ],
    {},
  )
  expect(d.nuovi.map((g) => g.id)).toEqual([4])
  expect(d.modificati).toEqual([
    {
      id: 2,
      nome: 'Cambia B.',
      cambi: ['nome: prima Cambia', 'squadra: Alfa → Beta', 'ruoli: T/A → T'],
    },
  ])
  expect(d.usciti.map((g) => g.nome)).toEqual(['Asterisco', 'Assente'])
  expect(d.daSalvare.map((g) => [g.id, g.serie_a, g.ruoli.join('/')])).toEqual([
    [1, 'Alfa', 'T/A'],
    [2, 'Beta', 'T'],
    [3, null, 'T/A'],
    [4, 'Alfa', 'T/A'],
  ])
})

test('stesso id e nome diverso: senza un sì, chi è nell’app non si tocca', () => {
  const confronta = (risposte: Record<number, boolean>) =>
    confrontaLista([file(1, 'Bianchi')], [app(1, 'Rossi')], risposte)
  for (const risposte of [{}, { 1: false }] as Record<number, boolean>[]) {
    const d = confronta(risposte)
    expect(d.casi).toHaveLength(1)
    expect(d.usciti).toEqual([])
    expect(d.daSalvare).toEqual([{ ...app(1, 'Rossi'), fvm: null }])
  }
  expect(confronta({ 1: true }).daSalvare).toMatchObject([{ id: 1, nome: 'Bianchi', fvm: 10 }])
})

test('stesso nome e id diverso: il sì aggiunge una seconda persona', () => {
  const confronta = (risposte: Record<number, boolean>) =>
    confrontaLista([file(9, 'Rossi')], [app(1, 'Rossi')], risposte)
  expect(confronta({ 9: false }).daSalvare.map((g) => g.id)).toEqual([1])
  const due = confronta({ 9: true })
  expect(due.nuovi.map((g) => g.id)).toEqual([9])
  expect(due.usciti.map((g) => g.id)).toEqual([1])
  expect(due.daSalvare.map((g) => g.id)).toEqual([9])
})
