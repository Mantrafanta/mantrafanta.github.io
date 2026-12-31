import { chiama, spiega } from './dati'
import { giornoItaliano, numero } from './formato'
import { oggi } from './prestiti'
import { supabase } from './supabase'
import { riassunto, type Trattativa } from './trattative'

export const TIPI_SCADENZA = {
  condizioni: 'Condizioni',
  pagamento: 'Da pagare',
  crediti: 'Crediti',
  prestito: 'Fine prestito',
  contratto: 'Fine contratto',
}
export type Scadenza = {
  tipo: keyof typeof TIPI_SCADENZA
  data: string
  titolo: string
  testo: string
  squadre: number[]
  a: string
}
export type DatiScadenze = { scadenze: Scadenza[]; squadre: Map<number, string> }

type ConCondizioni = Pick<
  Trattativa,
  'id' | 'proponente' | 'altra' | 'crediti_proponente' | 'crediti_altra'
> & {
  condizioni: string
  controllo_il: string
  giocatori: { giocatore: number; da: number; prestito_al: string | null; dati: { nome: string } }[]
}
type Pagamento = {
  id: number
  paga: number
  importo: number
  quando: string
  trattative: Omit<ConCondizioni, 'condizioni' | 'controllo_il'>
}
type Futuro = {
  squadra: number
  data: string
  descrizione: string
  importo: number
  operazione: string | null
}
type Legame = {
  al: string
  tesseramenti: { squadra: number; giocatori: { id: number; nome: string } }
}

const titolo = (t: Pagamento['trattative']) =>
  riassunto({
    ...t,
    giocatori: t.giocatori.map(({ dati, ...g }) => ({ ...g, nome: dati.nome })),
  })

/** Dalla più vicina; quelle passate e mai controllate sono quindi le prime. */
export async function leggiScadenze(): Promise<DatiScadenze> {
  const [condizioni, pagamenti, crediti, codici, prestiti, contratti, squadre] = await Promise.all([
    supabase
      .from('trattative')
      .select(
        'id, proponente, altra, crediti_proponente, crediti_altra, condizioni, controllo_il, giocatori:trattative_giocatori(giocatore, da, prestito_al, dati:giocatori(nome))',
      )
      .eq('stato', 'approvata')
      .eq('condizioni_chiuse', false)
      .not('condizioni', 'is', null)
      .not('controllo_il', 'is', null)
      .overrideTypes<ConCondizioni[], { merge: false }>(),
    supabase
      .from('trattative_esiti')
      .select(
        'id, paga, importo, quando, trattative(id, proponente, altra, crediti_proponente, crediti_altra, giocatori:trattative_giocatori(giocatore, da, prestito_al, dati:giocatori(nome)))',
      )
      .not('importo', 'is', null)
      .is('pagato_il', null)
      .eq('sostituito', false)
      .overrideTypes<Pagamento[], { merge: false }>(),
    supabase
      .from('movimenti')
      .select('squadra, data, descrizione, importo, operazione')
      .gte('data', oggi())
      .order('id')
      .overrideTypes<Futuro[], { merge: false }>(),
    supabase.from('trattative').select('id, codice').not('codice', 'is', null),
    supabase
      .from('prestiti')
      .select('al, squadra, tesseramenti(squadra, giocatori(id, nome))')
      .gte('al', oggi())
      .overrideTypes<(Legame & { squadra: number })[], { merge: false }>(),
    // Un contratto decade con il passaggio a un'altra squadra: conta solo quello di chi lo ha ancora.
    supabase
      .from('contratti')
      .select('al, tesseramenti!inner(squadra, giocatori(id, nome))')
      .gte('al', oggi())
      .is('tesseramenti.al', null)
      .overrideTypes<Legame[], { merge: false }>(),
    supabase.from('squadre').select('id, nome').order('nome'),
  ])
  const errore =
    condizioni.error ??
    pagamenti.error ??
    crediti.error ??
    codici.error ??
    prestiti.error ??
    contratti.error ??
    squadre.error
  if (errore) throw new Error(spiega(errore))
  const nomi = new Map(squadre.data!.map((s) => [s.id as number, s.nome as string]))
  const scadenze: Scadenza[] = [
    ...condizioni.data!.map((t) => ({
      tipo: 'condizioni' as const,
      data: t.controllo_il,
      titolo: titolo(t),
      testo: t.condizioni,
      squadre: [t.proponente, t.altra],
      a: `/mercato/${t.id}`,
    })),
    ...pagamenti.data!.map(({ paga, importo, quando, trattative: t }) => ({
      tipo: 'pagamento' as const,
      data: giornoItaliano(quando),
      titolo: titolo(t),
      testo: `${nomi.get(paga)} paga ${numero(importo)} cr a ${nomi.get(paga === t.altra ? t.proponente : t.altra)}`,
      squadre: [t.proponente, t.altra],
      a: `/mercato/${t.id}`,
    })),
    ...creditiFuturi(crediti.data!, nomi, codici.data! as Codice[]),
    ...prestiti.data!.map(({ al, squadra, tesseramenti: { squadra: di, giocatori: g } }) => ({
      tipo: 'prestito' as const,
      data: al,
      titolo: g.nome,
      testo: `Torna da ${nomi.get(squadra)} a ${nomi.get(di)}`,
      squadre: [di, squadra],
      a: `/rose/giocatore/${g.id}`,
    })),
    ...contratti.data!.map(({ al, tesseramenti: { squadra, giocatori: g } }) => ({
      tipo: 'contratto' as const,
      data: al,
      titolo: g.nome,
      testo: `Contratto con ${nomi.get(squadra)}`,
      squadre: [squadra],
      a: `/rose/giocatore/${g.id}`,
    })),
  ]
  return {
    scadenze: scadenze.toSorted(
      (a, b) => a.data.localeCompare(b.data) || a.titolo.localeCompare(b.titolo),
    ),
    squadre: nomi,
  }
}

type Codice = { id: number; codice: string }

/** I crediti già decisi per un giorno futuro: chi paga e chi riceve, in una riga sola. */
export function creditiFuturi(
  movimenti: Futuro[],
  nomi: Map<number, string>,
  codici: Codice[],
): Scadenza[] {
  const accordi = Map.groupBy(movimenti, (m) =>
    [m.data, m.operazione, m.descrizione, Math.abs(m.importo)].join('|'),
  )
  return [...accordi.values()].map((righe) => {
    const { data, descrizione, importo, operazione, squadra } = righe[0]!
    const paga = righe.find((m) => m.importo < 0)
    const riceve = righe.find((m) => m.importo > 0)
    const cr = `${numero(Math.abs(importo))} cr`
    const trattativa =
      codici.find((c) => c.codice === operazione)?.id ??
      operazione?.match(/^Trattativa (\d+)$/)?.[1]
    return {
      tipo: 'crediti',
      data,
      titolo: descrizione,
      testo:
        paga && riceve
          ? `${nomi.get(paga.squadra)} paga ${cr} a ${nomi.get(riceve.squadra)}`
          : `${nomi.get(squadra)} ${paga ? 'paga' : 'riceve'} ${cr}`,
      squadre: righe.map((m) => m.squadra),
      a: trattativa ? `/mercato/${trattativa}` : `/rose/${squadra}`,
    }
  })
}

export type NuovoEsito = {
  testo: string
  paga: number | null
  importo: number | null
  ricontrolla_il: string | null
  /** Prende il posto dell'ultimo esito, se non è ancora stato pagato. */
  corregge: boolean
}
export const registraEsito = (trattativa: number, e: NuovoEsito) =>
  chiama('condizioni_esito', {
    p_trattativa: trattativa,
    p_testo: e.testo,
    p_paga: e.paga,
    p_importo: e.importo,
    p_ricontrolla_il: e.ricontrolla_il,
    p_corregge: e.corregge,
  })
export const segnaPagata = (esito: number) => chiama('condizioni_pagata', { p_esito: esito })
