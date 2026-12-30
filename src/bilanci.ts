import { spiega } from './dati'
import { leggiFpf, nomeStagione, type DatiFpf, type RigaFpf } from './fpf'
import { leggiRose } from './rose'
import { supabase } from './supabase'

export type CreditiLeghe = { crediti: number; letti_il: string }
export type NbaSquadra = {
  posizione: number
  valore_rosa: number
  crediti: number
  base: number
  quota: number
  importo: number
}
export type Bilancio = {
  id: number
  nome: string
  presidente: string | null
  /** Prezzi dei giocatori di proprietà, oggi. */
  rosa: number
  /** L'ultimo saldo letto su Leghe: l'app non lo calcola. */
  leghe: CreditiLeghe | null
  /** Vuoto finché il Triumvirato non lo conferma. */
  nba: NbaSquadra | null
  /** Vuoto finché non si leggono i crediti dopo il mercato di gennaio. */
  fpf: RigaFpf | null
  fattore: number
}
export type DatiBilanci = {
  stagione: string
  /** Dove vale il fattore casa mostrato: dopo la conferma dell'FPF è già quello della stagione nuova. */
  stagioneFattore: string
  obiettivo: number
  squadre: Bilancio[]
  fpf: DatiFpf
}

export async function leggiBilanci(): Promise<DatiBilanci> {
  const [rose, fpf] = await Promise.all([leggiRose(), leggiFpf()])
  const [crediti, nba, obiettivo] = await Promise.all([
    supabase
      .from('crediti_leghe')
      .select('stagione, momento, squadra, crediti, letti_il')
      .gte('stagione', fpf.stagione)
      .order('letti_il', { ascending: false }),
    supabase
      .from('nba')
      .select('squadra, posizione, valore_rosa, crediti, base, quota, importo')
      .eq('stagione', fpf.stagione)
      .overrideTypes<(NbaSquadra & { squadra: number })[], { merge: false }>(),
    supabase
      .from('parametri')
      .select('valore')
      .eq('stagione', rose.stagione)
      .eq('chiave', 'nba_obiettivo')
      .single(),
  ])
  const errore = crediti.error ?? nba.error ?? obiettivo.error
  if (errore) throw new Error(spiega(errore))
  const gennaio = crediti.data!.some((c) => c.stagione === fpf.stagione && c.momento === 'gennaio')
  return {
    stagione: nomeStagione(rose.stagione),
    stagioneFattore: nomeStagione(fpf.stagione + Number(fpf.confermato)),
    obiettivo: obiettivo.data!.valore as number,
    fpf,
    squadre: rose.squadre.map((s) => {
      const riga = fpf.righe.find((r) => r.squadra === s.id)!
      return {
        id: s.id,
        nome: s.nome,
        presidente: s.presidente,
        rosa: s.valore,
        leghe: (crediti.data!.find((c) => c.squadra === s.id) as CreditiLeghe) ?? null,
        nba: nba.data!.find((n) => n.squadra === s.id) ?? null,
        fpf: gennaio ? riga : null,
        fattore: fpf.confermato ? riga.dopo : riga.prima,
      }
    }),
  }
}

export const CAUSALI: Record<string, string> = {
  trattativa: 'Trattative',
  nba: 'NBA',
  gol: 'Gol',
  dirigenza: 'Obiettivo dirigenza',
  coppa: 'Coppa',
  ulmi: 'ULMI',
  gettoni: 'Gettoni',
  multa: 'Multe',
  rettifica: 'Rettifiche',
  conferma: 'Conferme',
  contratto: 'Contratti',
  svincolo: 'Svincoli',
}
export type MovimentoSquadra = {
  id: number
  data: string
  causale: string
  descrizione: string
  importo: number
  autore: string | null
}

/** I movimenti di una squadra, dal più recente. Gli acquisti all'asta si vedono già come prezzi nella rosa. */
export async function leggiMovimenti(squadra: number, dallaStagione: number) {
  const { data, error } = await supabase
    .from('movimenti')
    .select('id, data, causale, descrizione, importo, utenti(nome)')
    .eq('squadra', squadra)
    .gte('stagione', dallaStagione)
    .in('causale', Object.keys(CAUSALI))
    .order('data', { ascending: false })
    .order('id', { ascending: false })
    .overrideTypes<
      (Omit<MovimentoSquadra, 'autore'> & { utenti: { nome: string } | null })[],
      { merge: false }
    >()
  if (error) throw new Error(spiega(error))
  return data.map(({ utenti, ...m }): MovimentoSquadra => ({ ...m, autore: utenti?.nome ?? null }))
}
