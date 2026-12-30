import type { NomeIcona } from './componenti/Icona'
import { chiama } from './dati'

export type Avvisato = {
  genere: 'fare' | 'info'
  /** Che cosa riguarda: dice dove si risolve. */
  cosa: string
  titolo: string
  testo: string
  entro: string | null
  /** La trattativa, la richiesta o il giocatore, se serve. */
  id: number | null
}

export const leggiAvvisi = () => chiama<Avvisato[]>('avvisi_leggi')

const DOVE: Record<string, { a: string; icona: NomeIcona }> = {
  estiva: { a: '/altro/dichiarazione', icona: 'documento' },
  clausole: { a: '/altro/clausole', icona: 'scudo' },
  contratti: { a: '/altro/contratti', icona: 'documento' },
  richiesta: { a: '/altro/richieste', icona: 'documento' },
  trattativa: { a: '/mercato', icona: 'scambio' },
  giocatore: { a: '/rose/giocatore', icona: 'orologio' },
  mercato: { a: '/mercato', icona: 'scambio' },
  approvazioni: { a: '/altro/approvazioni', icona: 'fatto' },
  condizioni: { a: '/altro/scadenzario', icona: 'orologio' },
  stagione: { a: '/altro/stagione', icona: 'orologio' },
}
/** La pagina in cui l'avviso si risolve. */
export function dove(a: Avvisato, squadra: number | undefined) {
  if (a.cosa === 'rosa') return { a: `/rose/${squadra}`, icona: 'maglia' as const }
  const d = DOVE[a.cosa]!
  return a.id ? { ...d, a: `${d.a}/${a.id}` } : d
}

/** Ciò che aspetta Triumvirato e admin, non la propria squadra. */
export const diGestione = (a: Avvisato) =>
  ['approvazioni', 'condizioni', 'stagione'].includes(a.cosa)
