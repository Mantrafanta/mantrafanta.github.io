import { expect, test, vi } from 'vitest'
import { scriviRiepilogo } from './riepilogo'
import type { Trattativa } from './trattative'

vi.mock('./supabase', () => ({ supabase: {} }))

const trattativa = (altro: Partial<Trattativa>): Trattativa => ({
  id: 1,
  proponente: 1,
  altra: 2,
  crediti_proponente: 10,
  crediti_altra: 0,
  effetto_il: '2027-01-10',
  stato: 'approvata',
  codice: null,
  sessione: 1,
  giocatori: [{ giocatore: 5, da: 2, nome: 'Verdi', prestito_al: null }],
  condizioni: null,
  controllo_il: null,
  condizioni_chiuse: false,
  da_pagare: false,
  ...altro,
})
const dati = {
  fase: 'Mercato invernale',
  date: [{ data: '2027-02-04', testo: 'ultimo giorno di Mercato invernale' }],
  scadenze: [],
  trattative: [],
  squadre: new Map([
    [1, 'Squadra Uno'],
    [2, 'Squadra Due'],
  ]),
}

test('mette le novità e tralascia le parti vuote', () => {
  const testo = scriviRiepilogo(
    {
      ...dati,
      scadenze: [
        { tipo: 'prestito', data: '2027-01-20', titolo: 'Neri', testo: '', squadre: [1], a: '/' },
        { tipo: 'prestito', data: '2027-06-30', titolo: 'Rossi', testo: '', squadre: [1], a: '/' },
      ],
      trattative: [
        trattativa({}),
        trattativa({ effetto_il: '2026-12-01', crediti_proponente: 99 }),
        trattativa({ stato: 'respinta', crediti_proponente: 98 }),
        trattativa({ stato: 'bozza', crediti_proponente: 97 }),
      ],
    },
    '2027-01-15',
  )
  expect(testo).toBe(
    `*Mantrafanta, 15 gennaio 2027*
Adesso: Mercato invernale

*Prossime date*
- 04/02/2027: ultimo giorno di Mercato invernale

*Trattative approvate, ultimi 14 giorni*
- Squadra Uno e Squadra Due: Verdi per 10 cr

*Scadenze, prossimi 14 giorni*
- 20/01/2027: fine prestito, Neri

https://mantrafanta.github.io`,
  )
})
