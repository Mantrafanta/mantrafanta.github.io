import { chiama, spiega } from './dati'
import { oggi } from './prestiti'
import type { Conclusa } from './controlli'
import { leggiRose, type DatiRose, type InRosa, type Squadra } from './rose'
import { leggiSessioni, type SessioneMercato } from './sessioni'
import { supabase } from './supabase'

export type StatoTrattativa = 'bozza' | 'proposta' | 'approvata' | 'respinta' | 'annullata'
export type Trattativa = {
  id: number
  proponente: number
  altra: number
  /** Crediti che ognuna paga all'altra. */
  crediti_proponente: number
  crediti_altra: number
  effetto_il: string | null
  stato: StatoTrattativa
  /** La sessione di mercato in cui è stata proposta. */
  sessione: number | null
  giocatori: { giocatore: number; da: number; nome: string }[]
}
/** Ciò che si può cambiare in una bozza. */
export type Scambio = Pick<
  Trattativa,
  'crediti_proponente' | 'crediti_altra' | 'effetto_il' | 'giocatori'
>

const COLONNE =
  'id, proponente, altra, crediti_proponente, crediti_altra, effetto_il, stato, sessione, giocatori:trattative_giocatori(giocatore, da, dati:giocatori(nome))'
type Letta = Omit<Trattativa, 'giocatori'> & {
  giocatori: { giocatore: number; da: number; dati: { nome: string } }[]
}
const pulisci = (t: Letta): Trattativa => ({
  ...t,
  giocatori: t.giocatori.map(({ dati, ...g }) => ({ ...g, nome: dati.nome })),
})

export type Passaggio = { id: number; stato: StatoTrattativa; quando: string; chi: string | null }
export type DatiDettaglio = {
  trattativa: Trattativa
  passaggi: Passaggio[]
  sessione: string | null
  squadre: Map<number, string>
}
/** Vuoto se la trattativa non esiste o è la bozza di un altro. */
export async function leggiDettaglio(id: number): Promise<DatiDettaglio | null> {
  const [trattativa, passaggi, sessioni, squadre] = await Promise.all([
    supabase
      .from('trattative')
      .select(COLONNE)
      .eq('id', id)
      .maybeSingle()
      .overrideTypes<Letta, { merge: false }>(),
    supabase
      .from('trattative_passaggi')
      .select('id, stato, quando, utenti(nome)')
      .eq('trattativa', id)
      .order('id')
      .overrideTypes<
        (Omit<Passaggio, 'chi'> & { utenti: { nome: string } | null })[],
        { merge: false }
      >(),
    leggiSessioni(),
    supabase.from('squadre').select('id, nome'),
  ])
  const errore = trattativa.error ?? passaggi.error ?? squadre.error
  if (errore) throw new Error(spiega(errore))
  if (!trattativa.data) return null
  const t = pulisci(trattativa.data)
  return {
    trattativa: t,
    passaggi: passaggi.data!.map(({ utenti, ...p }) => ({ ...p, chi: utenti?.nome ?? null })),
    sessione: sessioni.find((s) => s.id === t.sessione)?.nome ?? null,
    squadre: new Map(squadre.data!.map((s) => [s.id as number, s.nome as string])),
  }
}

export type DatiMercato = {
  trattative: Trattativa[]
  sessioni: SessioneMercato[]
  squadre: Map<number, string>
}
export async function leggiMercato(): Promise<DatiMercato> {
  const [trattative, sessioni, squadre] = await Promise.all([
    supabase
      .from('trattative')
      .select(COLONNE)
      .order('id', { ascending: false })
      .overrideTypes<Letta[], { merge: false }>(),
    leggiSessioni(),
    supabase.from('squadre').select('id, nome').order('nome'),
  ])
  const errore = trattative.error ?? squadre.error
  if (errore) throw new Error(spiega(errore))
  return {
    trattative: trattative.data!.map(pulisci),
    sessioni,
    squadre: new Map(squadre.data!.map((s) => [s.id as number, s.nome as string])),
  }
}

export type DatiBozza = {
  trattativa: Trattativa | null
  rose: DatiRose
  sessioni: SessioneMercato[]
  asta: string | null
  /** Quelle già approvate, per riconoscere i riacquisti. */
  concluse: Conclusa[]
}
export async function leggiBozza(id: number): Promise<DatiBozza> {
  const [trattativa, rose, sessioni, stagione, concluse] = await Promise.all([
    supabase
      .from('trattative')
      .select(COLONNE)
      .eq('id', id)
      .maybeSingle()
      .overrideTypes<Letta, { merge: false }>(),
    leggiRose(),
    leggiSessioni(),
    supabase.from('stagioni').select('asta_il').gte('asta_il', oggi()).order('asta_il').limit(1),
    supabase
      .from('trattative')
      .select('id, proponente, altra, sessione, giocatori:trattative_giocatori(giocatore, da)')
      .eq('stato', 'approvata')
      .overrideTypes<Conclusa[], { merge: false }>(),
  ])
  const errore = trattativa.error ?? stagione.error ?? concluse.error
  if (errore) throw new Error(spiega(errore))
  return {
    trattativa: trattativa.data && pulisci(trattativa.data),
    rose,
    sessioni,
    asta: (stagione.data![0]?.asta_il as string | undefined) ?? null,
    concluse: concluse.data!,
  }
}

export const creaTrattativa = (altra: number) =>
  chiama<number>('trattativa_crea', { p_altra: altra })
export const salvaTrattativa = (id: number, s: Scambio) =>
  chiama('trattativa_salva', {
    p_trattativa: id,
    p_crediti_proponente: s.crediti_proponente,
    p_crediti_altra: s.crediti_altra,
    p_effetto_il: s.effetto_il,
    p_giocatori: s.giocatori.map(({ giocatore, da }) => ({ giocatore, da })),
  })
export const eliminaBozza = (id: number) => chiama('trattativa_elimina_bozza', { p_trattativa: id })
export const proponi = (id: number) => chiama('trattativa_proponi', { p_trattativa: id })

/** Con "correggi" lo stesso accordo torna in una bozza nuova, e ne restituisce il numero. */
export const ritira = (id: number, correggi: boolean) =>
  chiama<number | null>('trattativa_ritira', { p_trattativa: id, p_correggi: correggi })

/** Dal 1° luglio all'asta principale gli accordi valgono dall'asta; negli altri mesi da subito. */
export const effettoProposto = (asta: string | null, giorno = oggi()) =>
  asta && asta >= giorno && giorno >= `${asta.slice(0, 4)}-07-01` ? asta : giorno

/** Di proprietà e in rosa: chi è in prestito, da una parte o dall'altra, per ora non si scambia. */
export const cedibili = (s: Squadra) =>
  s.rosa.filter((g) => g.proprietaria === s.id && !g.prestito_al)

/** Per esempio "Verdi ⇄ Neri + 10 cr" oppure "Marroni per 14 cr". */
export function riassunto(t: Trattativa) {
  const lato = (squadra: number, crediti: number) => {
    const nomi = t.giocatori.filter((g) => g.da === squadra).map((g) => g.nome)
    return { nomi, testo: [...nomi, ...(crediti > 0 ? [`${crediti} cr`] : [])].join(' + ') }
  }
  const a = lato(t.proponente, t.crediti_proponente)
  const b = lato(t.altra, t.crediti_altra)
  if (!a.testo && !b.testo) return 'Ancora vuota'
  if (!a.testo || !b.testo) return `${a.testo || b.testo} in cambio di niente`
  if (a.nomi.length === 0) return `${b.testo} per ${a.testo}`
  if (b.nomi.length === 0) return `${a.testo} per ${b.testo}`
  return `${a.testo} ⇄ ${b.testo}`
}

export type Conti = {
  giocatori: number
  portieri: number
  valore: number
  crediti: number
  budget: number
}
export type Effetto = { prima: Conti; dopo: Conti; riceve: string }

/** Come cambia una squadra. Chi passa porta con sé il suo prezzo, come nel file delle rose di Leghe. */
export function effetto(
  squadra: Squadra,
  cede: InRosa[],
  riceve: InRosa[],
  paga: number,
  incassa: number,
): Effetto {
  const portieri = (g: InRosa[]) => g.filter((x) => x.reparto === 'P').length
  const prezzi = (g: InRosa[]) => g.reduce((n, x) => n + x.prezzo, 0)
  const prima: Conti = {
    giocatori: squadra.rosa.length,
    portieri: squadra.portieri,
    valore: squadra.valore,
    crediti: squadra.budget.crediti.attuale,
    budget: squadra.budget.totale.attuale,
  }
  const valore = prezzi(riceve) - prezzi(cede)
  const dopo: Conti = {
    giocatori: prima.giocatori + riceve.length - cede.length,
    portieri: prima.portieri + portieri(riceve) - portieri(cede),
    valore: prima.valore + valore,
    crediti: prima.crediti + incassa - paga,
    budget: prima.budget + valore + incassa - paga,
  }
  return {
    prima,
    dopo,
    riceve:
      [...riceve.map((g) => g.nome), ...(incassa > 0 ? [`${incassa} cr`] : [])].join(' e ') ||
      'niente',
  }
}
