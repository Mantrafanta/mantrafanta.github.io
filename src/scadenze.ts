import { chiama, spiega } from './dati'
import { oggi } from './prestiti'
import { supabase } from './supabase'
import { riassunto, type Trattativa } from './trattative'

export const TIPI_SCADENZA = {
  condizioni: 'Condizioni',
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
type Legame = {
  al: string
  tesseramenti: { squadra: number; giocatori: { id: number; nome: string } }
}

/** Dalla più vicina; quelle passate e mai controllate sono quindi le prime. */
export async function leggiScadenze(): Promise<DatiScadenze> {
  const [condizioni, prestiti, contratti, squadre] = await Promise.all([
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
  const errore = condizioni.error ?? prestiti.error ?? contratti.error ?? squadre.error
  if (errore) throw new Error(spiega(errore))
  const nomi = new Map(squadre.data!.map((s) => [s.id as number, s.nome as string]))
  const scadenze: Scadenza[] = [
    ...condizioni.data!.map((t) => ({
      tipo: 'condizioni' as const,
      data: t.controllo_il,
      titolo: riassunto({
        ...t,
        giocatori: t.giocatori.map(({ dati, ...g }) => ({ ...g, nome: dati.nome })),
      }),
      testo: t.condizioni,
      squadre: [t.proponente, t.altra],
      a: `/mercato/${t.id}`,
    })),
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

export type NuovoEsito = {
  testo: string
  paga: number | null
  importo: number | null
  ricontrolla_il: string | null
}
export const registraEsito = (trattativa: number, e: NuovoEsito) =>
  chiama('condizioni_esito', {
    p_trattativa: trattativa,
    p_testo: e.testo,
    p_paga: e.paga,
    p_importo: e.importo,
    p_ricontrolla_il: e.ricontrolla_il,
  })
