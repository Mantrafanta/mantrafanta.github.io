import { componi, type Budget } from './budget'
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
  prezzo: number
  prestito_al: string | null
  contratto_al: string | null
  fvm: number | null
  u21: boolean | null
}
/** Una riga della vista "budget": il valore della rosa oppure una causale dei movimenti. */
export type VoceBudget = { squadra: number; voce: string; attuale: number; previsto: number }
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
  budget: Budget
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
  const [stagione, squadre, utenti, rose, budget, parametri, aggiornate] = await Promise.all([
    supabase.from('stagioni').select('anno').eq('stato', 'in_corso').single(),
    supabase.from('squadre').select('id, nome').order('nome'),
    supabase.from('utenti').select('nome, squadra'),
    supabase
      .from('rose')
      .select(
        'giocatore, nome, reparto, ruoli, serie_a, proprietaria, squadra, prezzo, prestito_al, contratto_al, fvm, u21',
      )
      .order('nome')
      .overrideTypes<InRosa[], { merge: false }>(),
    supabase
      .from('budget')
      .select('squadra, voce, attuale, previsto')
      .overrideTypes<VoceBudget[], { merge: false }>(),
    supabase
      .from('parametri')
      .select('stagione, chiave, valore')
      .in('chiave', ['rosa_min', 'rosa_max', 'portieri_min']),
    chiama<string | null>('rose_aggiornate_il'),
  ])
  const errore =
    stagione.error ?? squadre.error ?? utenti.error ?? rose.error ?? budget.error ?? parametri.error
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
          budget: componi(budget.data!.filter((v) => v.squadra === s.id)),
        },
        rose.data!,
        limiti,
      ),
    ),
  }
}

/** Una squadra con i suoi giocatori, presi da quelli di tutta la Lega, e i controlli sui limiti. */
export function componiSquadra(
  { id, nome, presidente, budget }: Pick<Squadra, 'id' | 'nome' | 'presidente' | 'budget'>,
  tutti: InRosa[],
  limiti: Limiti,
): Squadra {
  const rosa = tutti.filter((g) => g.squadra === id)
  const portieri = rosa.filter((g) => g.reparto === 'P').length
  return {
    id,
    nome,
    presidente,
    budget,
    rosa,
    ceduti: tutti.filter((g) => g.proprietaria === id && g.squadra !== id),
    portieri,
    valore: somma(tutti.filter((g) => g.proprietaria === id).map((g) => g.prezzo)),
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

export type Movimento = {
  id: number
  data: string
  causale: string
  descrizione: string
  importo: number
  operazione: string | null
}

export async function leggiMovimenti(squadra: number, stagione: number): Promise<Movimento[]> {
  const { data, error } = await supabase
    .from('movimenti')
    .select('id, data, causale, descrizione, importo, operazione')
    .eq('squadra', squadra)
    .eq('stagione', stagione)
    .order('data', { ascending: false })
    .order('id', { ascending: false })
  if (error) throw new Error(spiega(error))
  return data
}
