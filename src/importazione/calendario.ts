import { normalizza } from '../cerca'
import type { InClassifica } from './riconosci'

export type Partita = {
  /** Della Lega, non della Serie A. */
  giornata: number
  casa: string
  fuori: string
  golCasa: number
  golFuori: number
  puntiCasa: number
  puntiFuori: number
}

/** Le giornate in cui tutte le partite hanno un risultato, a partire dalla prima. */
export function giornateComplete(partite: Partita[], perGiornata: number) {
  let n = 0
  while (perGiornata > 0 && partite.filter((p) => p.giornata === n + 1).length === perGiornata) n++
  return n
}

type Conto = Omit<InClassifica, 'posizione'> & { punti: number; fantapunti: number }

/**
 * La classifica dopo una giornata, ricavata dai risultati. A pari punti conta la somma dei fantapunti,
 * poi i gol fatti: le posizioni vere restano quelle del file Classifica.
 */
export function classificaDa(partite: Partita[], giornata: number): InClassifica[] {
  const conti = new Map<string, Conto>()
  const aggiungi = (squadra: string, fatti: number, subiti: number, fantapunti: number) => {
    const c = conti.get(normalizza(squadra)) ?? {
      squadra,
      giocate: 0,
      vinte: 0,
      pareggiate: 0,
      perse: 0,
      gol: 0,
      punti: 0,
      fantapunti: 0,
    }
    c.giocate++
    if (fatti > subiti) c.vinte++
    else if (fatti === subiti) c.pareggiate++
    else c.perse++
    c.punti += fatti > subiti ? 3 : fatti === subiti ? 1 : 0
    c.gol += fatti
    c.fantapunti += fantapunti
    conti.set(normalizza(squadra), c)
  }
  for (const p of partite) {
    if (p.giornata > giornata) continue
    aggiungi(p.casa, p.golCasa, p.golFuori, p.puntiCasa)
    aggiungi(p.fuori, p.golFuori, p.golCasa, p.puntiFuori)
  }
  return [...conti.values()]
    .toSorted((a, b) => b.punti - a.punti || b.fantapunti - a.fantapunti || b.gol - a.gol)
    .map(({ squadra, giocate, vinte, pareggiate, perse, gol }, i) => ({
      posizione: i + 1,
      squadra,
      giocate,
      vinte,
      pareggiate,
      perse,
      gol,
    }))
}
