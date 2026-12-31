import { chiama, spiega } from './dati'
import { supabase } from './supabase'

export type Reparto = 'P' | 'D' | 'C' | 'A'
export const REPARTI: Record<Reparto, string> = {
  P: 'Portieri',
  D: 'Difensori',
  C: 'Centrocampisti e trequartisti',
  A: 'Attaccanti',
}
export const RUOLI = ['POR', 'B', 'DD', 'DS', 'DC', 'E', 'M', 'C', 'W', 'T', 'A', 'PC']

export type InRosa = {
  giocatore: number
  nome: string
  reparto: Reparto
  ruoli: string[]
  serie_a: string | null
  proprietaria: number
  squadra: number
  /** Quanto vale in rosa: il costo su Leghe o, per chi lo ha preso, l'ultimo FVM di giugno. */
  prezzo: number
  /** Il costo su Leghe di chi vale il FVM di giugno; vuoto se il prezzo è già il costo. */
  costo: number | null
  prestito_al: string | null
  contratto_al: string | null
  /** Durata come la chiama la Lega: "2 ANNI" o "3 ANNI". */
  contratto_anni: number | null
  fvm: number | null
  u21: boolean | null
}
/** Quanto vale per una squadra: chi lo ha ricevuto in prestito non lo conta. */
export const valorePer = (squadra: number, g: InRosa) => (g.proprietaria === squadra ? g.prezzo : 0)

/** Da dove viene quel valore, con le parole della scheda del giocatore. */
export const originePer = (squadra: number, g: InRosa) =>
  g.proprietaria !== squadra ? 'In prestito' : g.costo === null ? 'Costo' : 'FVM di giugno'

export type Limiti = { rosa_min: number; rosa_max: number; portieri_min: number }
export type Squadra = {
  id: number
  nome: string
  presidente: string | null
  /** Chi è in rosa oggi, prestiti ricevuti compresi: è il numero che conta per i limiti. */
  rosa: InRosa[]
  /** Di proprietà, ma in rosa a un'altra squadra. */
  ceduti: InRosa[]
  portieri: number
  /** Prezzi dei giocatori di proprietà, anche se in prestito altrove. */
  valore: number
  fuoriLimite: string[]
}
export type DatiRose = {
  stagione: number
  limiti: Limiti
  squadre: Squadra[]
  /** Giorno dell'ultimo file delle rose confermato; vuoto se non ce ne sono. */
  aggiornate: string | null
}

export async function leggiRose(): Promise<DatiRose> {
  const [stagione, squadre, utenti, rose, parametri, aggiornate] = await Promise.all([
    supabase.from('stagioni').select('anno').eq('stato', 'in_corso').single(),
    supabase.from('squadre').select('id, nome').order('nome'),
    supabase.from('utenti').select('nome, squadra'),
    supabase
      .from('rose')
      .select(
        'giocatore, nome, reparto, ruoli, serie_a, proprietaria, squadra, prezzo, costo, prestito_al, contratto_al, contratto_anni, fvm, u21',
      )
      .order('nome')
      .overrideTypes<InRosa[], { merge: false }>(),
    supabase
      .from('parametri')
      .select('stagione, chiave, valore')
      .in('chiave', ['rosa_min', 'rosa_max', 'portieri_min']),
    chiama<string | null>('rose_aggiornate_il'),
  ])
  const errore = stagione.error ?? squadre.error ?? utenti.error ?? rose.error ?? parametri.error
  if (errore) throw new Error(spiega(errore))

  const anno = stagione.data!.anno as number
  const limiti = Object.fromEntries(
    parametri.data!.filter((p) => p.stagione === anno).map((p) => [p.chiave, p.valore]),
  ) as Limiti
  return {
    stagione: anno,
    limiti,
    aggiornate,
    squadre: squadre.data!.map((s) =>
      componiSquadra(
        {
          id: s.id,
          nome: s.nome,
          presidente: utenti.data!.find((u) => u.squadra === s.id)?.nome ?? null,
        },
        rose.data!,
        limiti,
      ),
    ),
  }
}

/** Una squadra con i suoi giocatori, presi da quelli di tutta la Lega, e i controlli sui limiti. */
function componiSquadra(
  { id, nome, presidente }: Pick<Squadra, 'id' | 'nome' | 'presidente'>,
  tutti: InRosa[],
  limiti: Limiti,
): Squadra {
  const rosa = tutti.filter((g) => g.squadra === id)
  const portieri = rosa.filter((g) => g.reparto === 'P').length
  return {
    id,
    nome,
    presidente,
    rosa,
    ceduti: tutti.filter((g) => g.proprietaria === id && g.squadra !== id),
    portieri,
    valore: somma(tutti.map((g) => valorePer(id, g))),
    fuoriLimite: fuoriLimite(rosa.length, portieri, limiti),
  }
}

const somma = (numeri: number[]) => numeri.reduce((a, b) => a + b, 0)

export function fuoriLimite(giocatori: number, portieri: number, l: Limiti) {
  const problemi: string[] = []
  if (giocatori < l.rosa_min) problemi.push(`${giocatori} giocatori, il minimo è ${l.rosa_min}`)
  if (giocatori > l.rosa_max) problemi.push(`${giocatori} giocatori, il massimo è ${l.rosa_max}`)
  if (portieri < l.portieri_min)
    problemi.push(
      `${portieri} ${portieri === 1 ? 'portiere' : 'portieri'}, il minimo è ${l.portieri_min}`,
    )
  return problemi
}
