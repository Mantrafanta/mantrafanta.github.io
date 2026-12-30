import { chiama, spiega } from './dati'
import { leggiRichieste, type Dichiarazione } from './dichiarazioni'
import { leggiRose, type DatiRose } from './rose'
import { leggiSessioni, situazione } from './sessioni'
import { supabase } from './supabase'

/** Perché si svincola un giocatore: ogni caso ha il suo recupero (specifiche, punto 5.4). */
export type CasoSvincolo = 'volontario' | 'estero' | 'lascia' | 'u21' | 'esubero'
export const CASI: Record<CasoSvincolo, string> = {
  volontario: 'Svincolo volontario',
  estero: 'Va all’estero',
  lascia: 'Lascia la Serie A, ma resta in Italia',
  u21: 'U21 non portato negli 8+3',
  esubero: 'Esubero non sanato',
}
/** Quanto si recupera in un caso. Lo calcola il database, che lo ricontrolla all'invio. */
export type Recupero = {
  caso: CasoSvincolo
  squadra: number
  base: 'prezzo' | 'fvm'
  /** Vuoto se manca il FVM di un giocatore sotto contratto. */
  valore: number | null
  percento: number
  recupero: number | null
  /** Perché oggi non si può; vuoto se si può. */
  vietato: string | null
}
export const leggiCasi = (giocatore: number) =>
  chiama<Recupero[]>('svincolo_casi', { p_giocatore: giocatore })

export type DatiSvincoli = { rose: DatiRose; aperto: boolean; richieste: Dichiarazione[] }
/** Le rose, se il mercato è aperto e le richieste di svincolo che si possono vedere. */
export async function leggiSvincoli(): Promise<DatiSvincoli> {
  const [rose, sessioni, richieste] = await Promise.all([
    leggiRose(),
    leggiSessioni(),
    leggiRichieste('svincolo'),
  ])
  return { rose, aperto: !!situazione(sessioni).aperta, richieste }
}

export type Libero = { id: number; nome: string; ruoli: string[]; serie_a: string | null }
/** I giocatori del listone senza squadra con almeno uno di questi ruoli. */
export async function leggiLiberi(ruoli: string[], rose: DatiRose): Promise<Libero[]> {
  const { data, error } = await supabase
    .from('giocatori')
    .select('id, nome, ruoli, serie_a')
    .not('serie_a', 'is', null)
    .overlaps('ruoli', ruoli)
    .order('nome')
    .overrideTypes<Libero[], { merge: false }>()
  if (error) throw new Error(spiega(error))
  const presi = new Set(rose.squadre.flatMap((s) => s.rosa).map((g) => g.giocatore))
  return data.filter((g) => !presi.has(g.id))
}

export const chiediSvincolo = (
  giocatore: number,
  caso: CasoSvincolo,
  sostituto?: { giocatore: number; prezzo: number },
) =>
  chiama<number>('svincolo_richiedi', {
    p_giocatore: giocatore,
    p_caso: caso,
    p_sostituto: sostituto?.giocatore ?? null,
    p_prezzo: sostituto?.prezzo ?? null,
  })
