import type { Allegato } from './allegati'
import { chiama, spiega } from './dati'
import { oggi } from './prestiti'
import {
  controllaRosa,
  controllaPrestito,
  controllaRiacquisti,
  type Conclusa,
  type Controllo,
} from './controlli'
import { leggiRose, type DatiRose, type InRosa, type Squadra } from './rose'
import { leggiSessioni, situazione, type SessioneMercato } from './sessioni'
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
  /** Solo per quelle di prima dell'app: è anche il codice dei loro movimenti. */
  codice: string | null
  /** La sessione di mercato in cui è stata proposta. */
  sessione: number | null
  /** Con una data è in prestito fino a quel giorno; altrimenti passa a titolo definitivo. */
  giocatori: { giocatore: number; da: number; nome: string; prestito_al: string | null }[]
  /** Condizioni e pagamenti futuri: testo libero e il giorno in cui controllare se si sono verificati. */
  condizioni: string | null
  controllo_il: string | null
  /** Vero se non c'è più niente da controllare. */
  condizioni_chiuse: boolean
  /** Una condizione risolta aspetta il pagamento su Leghe. */
  da_pagare: boolean
}
/** Ciò che si può cambiare in una bozza. */
export type Scambio = Pick<
  Trattativa,
  | 'crediti_proponente'
  | 'crediti_altra'
  | 'effetto_il'
  | 'giocatori'
  | 'condizioni'
  | 'controllo_il'
>

const COLONNE =
  'id, proponente, altra, crediti_proponente, crediti_altra, effetto_il, stato, codice, sessione, giocatori:trattative_giocatori(giocatore, da, prestito_al, dati:giocatori(nome)), condizioni, controllo_il, condizioni_chiuse, da_pagare'
type Letta = Omit<Trattativa, 'giocatori'> & {
  giocatori: (Omit<Trattativa['giocatori'][number], 'nome'> & { dati: { nome: string } })[]
}
const pulisci = (t: Letta): Trattativa => ({
  ...t,
  giocatori: t.giocatori.map(({ dati, ...g }) => ({ ...g, nome: dati.nome })),
})

export type Passaggio = {
  id: number
  stato: StatoTrattativa
  quando: string
  nota: string | null
  chi: string | null
}
export type MovimentoTrattativa = {
  id: number
  squadra: number
  data: string
  descrizione: string
  importo: number
}
export type Esito = {
  id: number
  testo: string
  paga: number | null
  importo: number | null
  ricontrolla_il: string | null
  pagato_il: string | null
  /** Corretto prima del pagamento: i suoi crediti non si devono più. */
  sostituito: boolean
  quando: string
  chi: string | null
}
export type DatiDettaglio = {
  trattativa: Trattativa
  passaggi: Passaggio[]
  movimenti: MovimentoTrattativa[]
  esiti: Esito[]
  allegati: Allegato[]
  sessione: string | null
  squadre: Map<number, string>
}
/** Vuoto se la trattativa non esiste o è la bozza di un altro. */
export async function leggiDettaglio(id: number): Promise<DatiDettaglio | null> {
  const [trattativa, passaggi, sessioni, squadre, esiti, allegati] = await Promise.all([
    supabase
      .from('trattative')
      .select(COLONNE)
      .eq('id', id)
      .maybeSingle()
      .overrideTypes<Letta, { merge: false }>(),
    supabase
      .from('trattative_passaggi')
      .select('id, stato, quando, nota, utenti(nome)')
      .eq('trattativa', id)
      .order('id')
      .overrideTypes<
        (Omit<Passaggio, 'chi'> & { utenti: { nome: string } | null })[],
        { merge: false }
      >(),
    leggiSessioni(),
    supabase.from('squadre').select('id, nome'),
    supabase
      .from('trattative_esiti')
      .select(
        'id, testo, paga, importo, ricontrolla_il, pagato_il, sostituito, quando, utenti(nome)',
      )
      .eq('trattativa', id)
      .order('id')
      .overrideTypes<
        (Omit<Esito, 'chi'> & { utenti: { nome: string } | null })[],
        { merge: false }
      >(),
    supabase
      .from('allegati')
      .select('id, autore, quando, utenti(nome)')
      .eq('trattativa', id)
      .order('id')
      .overrideTypes<
        (Omit<Allegato, 'chi'> & { utenti: { nome: string } | null })[],
        { merge: false }
      >(),
  ])
  const errore =
    trattativa.error ?? passaggi.error ?? squadre.error ?? esiti.error ?? allegati.error
  if (errore) throw new Error(spiega(errore))
  if (!trattativa.data) return null
  const t = pulisci(trattativa.data)
  const movimenti = await supabase
    .from('movimenti')
    .select('id, squadra, data, descrizione, importo')
    .eq('operazione', t.codice ?? `Trattativa ${t.id}`)
    .order('id')
    .overrideTypes<MovimentoTrattativa[], { merge: false }>()
  if (movimenti.error) throw new Error(spiega(movimenti.error))
  return {
    trattativa: t,
    passaggi: passaggi.data!.map(({ utenti, ...p }) => ({ ...p, chi: utenti?.nome ?? null })),
    movimenti: movimenti.data,
    esiti: esiti.data!.map(({ utenti, ...e }) => ({ ...e, chi: utenti?.nome ?? null })),
    allegati: allegati.data!.map(({ utenti, ...a }) => ({ ...a, chi: utenti?.nome ?? null })),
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

/** Ciò che serve per controllare una trattativa. */
export type Contesto = {
  rose: DatiRose
  sessioni: SessioneMercato[]
  /** Quelle già approvate, per riconoscere i riacquisti. */
  concluse: Conclusa[]
}
export async function leggiContesto(): Promise<Contesto> {
  const [rose, sessioni, concluse] = await Promise.all([
    leggiRose(),
    leggiSessioni(),
    supabase
      .from('trattative')
      .select(
        'id, proponente, altra, sessione, giocatori:trattative_giocatori(giocatore, da, prestito_al)',
      )
      .eq('stato', 'approvata')
      .overrideTypes<Conclusa[], { merge: false }>(),
  ])
  if (concluse.error) throw new Error(spiega(concluse.error))
  return { rose, sessioni, concluse: concluse.data }
}

export type DatiBozza = Contesto & { trattativa: Trattativa | null; asta: string | null }
export async function leggiBozza(id: number): Promise<DatiBozza> {
  const [trattativa, contesto, stagione] = await Promise.all([
    supabase
      .from('trattative')
      .select(COLONNE)
      .eq('id', id)
      .maybeSingle()
      .overrideTypes<Letta, { merge: false }>(),
    leggiContesto(),
    supabase.from('stagioni').select('asta_il').gte('asta_il', oggi()).order('asta_il').limit(1),
  ])
  const errore = trattativa.error ?? stagione.error
  if (errore) throw new Error(spiega(errore))
  return {
    ...contesto,
    trattativa: trattativa.data && pulisci(trattativa.data),
    asta: (stagione.data![0]?.asta_il as string | undefined) ?? null,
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
    p_giocatori: s.giocatori.map(({ giocatore, da, prestito_al }) => ({
      giocatore,
      da,
      prestito_al,
    })),
    p_condizioni: s.condizioni,
    p_controllo_il: s.controllo_il,
  })
export const eliminaBozza = (id: number) => chiama('trattativa_elimina_bozza', { p_trattativa: id })
export const proponi = (id: number) => chiama('trattativa_proponi', { p_trattativa: id })

/** Con "correggi" lo stesso accordo torna in una bozza nuova, e ne restituisce il numero. */
export const ritira = (id: number, correggi: boolean) =>
  chiama<number | null>('trattativa_ritira', { p_trattativa: id, p_correggi: correggi })

export const approva = (id: number) =>
  chiama('trattativa_approva', { p_trattativa: id, p_ufficiale: true })
export const respingi = (id: number, motivo: string) =>
  chiama('trattativa_respingi', { p_trattativa: id, p_motivo: motivo })
export const correggiCrediti = (id: number, proponente: number, altra: number, motivo: string) =>
  chiama('trattativa_correggi_crediti', {
    p_trattativa: id,
    p_crediti_proponente: proponente,
    p_crediti_altra: altra,
    p_motivo: motivo,
  })

/** Approvata, diventa effettiva da sola il giorno stabilito. Quelle di prima dell'app lo sono già. */
export const effettiva = (t: Pick<Trattativa, 'stato' | 'effetto_il'>, giorno = oggi()) =>
  t.stato === 'approvata' && (!t.effetto_il || t.effetto_il <= giorno)
export const statoMostrato = (
  t: Pick<Trattativa, 'stato' | 'effetto_il' | 'da_pagare'>,
): StatoTrattativa | 'effettiva' | 'da pagare' =>
  effettiva(t) ? (t.da_pagare ? 'da pagare' : 'effettiva') : t.stato

export const daPagare = (e: Esito) => e.importo !== null && !e.pagato_il && !e.sostituito

/** Dal 1° luglio all'asta principale gli accordi valgono dall'asta; negli altri mesi da subito. */
export const effettoProposto = (asta: string | null, giorno = oggi()) =>
  asta && asta >= giorno && giorno >= `${asta.slice(0, 4)}-07-01` ? asta : giorno

/** Di proprietà e in rosa, più chi è in prestito proprio all'altra squadra: lo può riscattare o prorogare. */
export const cedibili = (s: Squadra, altra: number) => [
  ...s.rosa.filter((g) => g.proprietaria === s.id && !g.prestito_al),
  ...s.ceduti.filter((g) => g.squadra === altra),
]

/** Per esempio "Verdi ⇄ Neri + 10 cr" oppure "Marroni per 14 cr". */
export function riassunto(
  t: Pick<
    Trattativa,
    'proponente' | 'altra' | 'crediti_proponente' | 'crediti_altra' | 'giocatori'
  >,
) {
  const lato = (squadra: number, crediti: number) => {
    const nomi = t.giocatori
      .filter((g) => g.da === squadra)
      .map((g) => (g.prestito_al ? `${g.nome} in prestito` : g.nome))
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
}
export type Effetto = { prima: Conti; dopo: Conti; riceve: string }

/**
 * Come cambia una squadra. Chi passa porta con sé il suo prezzo, come nel file delle rose di Leghe.
 * Chi va in prestito cambia solo rosa: il suo prezzo resta alla proprietaria.
 */
export function effetto(
  squadra: Squadra,
  cede: InRosa[],
  riceve: InRosa[],
  incassa: number,
  inPrestito: (giocatore: number) => boolean = () => false,
): Effetto {
  const portieri = (g: InRosa[]) => g.filter((x) => x.reparto === 'P').length
  const prezzi = (g: InRosa[]) =>
    g.reduce((n, x) => n + (inPrestito(x.giocatore) ? 0 : x.prezzo), 0)
  const prima: Conti = {
    giocatori: squadra.rosa.length,
    portieri: squadra.portieri,
    valore: squadra.valore,
  }
  // Chi è già in prestito dall'altra parte non cambia rosa.
  const mossi = (g: InRosa[]) => g.filter((x) => x.squadra === x.proprietaria)
  const [entra, esce] = [mossi(riceve), mossi(cede)]
  const dopo: Conti = {
    giocatori: prima.giocatori + entra.length - esce.length,
    portieri: prima.portieri + portieri(entra) - portieri(esce),
    valore: prima.valore + prezzi(riceve) - prezzi(cede),
  }
  return {
    prima,
    dopo,
    riceve:
      [
        ...riceve.map((g) => (inPrestito(g.giocatore) ? `${g.nome} in prestito` : g.nome)),
        ...(incassa > 0 ? [`${incassa} cr`] : []),
      ].join(' e ') || 'niente',
  }
}

export type LatoControllato = { nome: string; effetto: Effetto; avvisi: Controllo[] }

/** L'effetto sulle due squadre e tutti gli avvisi del regolamento. */
export function controlla(
  { rose, sessioni, concluse }: Contesto,
  t: Pick<Trattativa, 'proponente' | 'altra'>,
  cede: InRosa[],
  riceve: InRosa[],
  s: Omit<Scambio, 'condizioni' | 'controllo_il'>,
) {
  const { aperta } = situazione(sessioni)
  const mia = rose.squadre.find((x) => x.id === t.proponente)!
  const altra = rose.squadre.find((x) => x.id === t.altra)!
  const prestati = new Map(
    s.giocatori.flatMap((g) => (g.prestito_al ? [[g.giocatore, g.prestito_al] as const] : [])),
  )
  const inPrestito = (g: number) => prestati.has(g)
  const lato = (squadra: Squadra, e: Effetto): LatoControllato => ({
    nome: squadra.nome,
    effetto: e,
    avvisi: controllaRosa(e.dopo, rose.limiti, !!aperta),
  })
  return {
    lati: [
      lato(mia, effetto(mia, cede, riceve, s.crediti_altra, inPrestito)),
      lato(altra, effetto(altra, riceve, cede, s.crediti_proponente, inPrestito)),
    ],
    riacquisti: [
      ...controllaRiacquisti(mia, riceve, concluse, aperta),
      ...controllaRiacquisti(altra, cede, concluse, aperta),
    ],
    accordi: [
      ...[...cede, ...riceve]
        .filter((g) => g.contratto_al && !inPrestito(g.giocatore))
        .map((g): Controllo => ({
          titolo: `Il contratto di ${g.nome} decade`,
          testo: 'Succede a ogni trasferimento.',
          regola: '13.1',
        })),
      ...s.giocatori.flatMap((g) => controllaPrestito(g, s.effetto_il)),
    ],
  }
}

/** Come sopra, per una trattativa già proposta: c'è anche chi nel frattempo non si può più scambiare. */
export function controllaProposta(contesto: Contesto, t: Trattativa) {
  const tutti = contesto.rose.squadre.flatMap((x) =>
    cedibili(x, x.id === t.proponente ? t.altra : t.proponente),
  )
  const lato = (squadra: number) =>
    t.giocatori.flatMap(
      (g) =>
        (g.da === squadra &&
          tutti.find((x) => x.giocatore === g.giocatore && x.proprietaria === squadra)) ||
        [],
    )
  const cede = lato(t.proponente)
  const riceve = lato(t.altra)
  const { lati, riacquisti, accordi } = controlla(contesto, t, cede, riceve, t)
  const persi = t.giocatori
    .filter((g) => ![...cede, ...riceve].some((x) => x.giocatore === g.giocatore))
    .map((g) => g.nome)
  return { lati, comuni: [...riacquisti, ...accordi], persi }
}
export type Verifica = ReturnType<typeof controllaProposta>
