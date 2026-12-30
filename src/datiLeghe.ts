import { chiama, spiega } from './dati'
import { supabase } from './supabase'

export type Momento = 'gennaio' | 'giugno'
/** I numeri di una squadra; a gennaio serve solo il primo. */
export type Numeri = {
  squadra: number
  gol: number
  posizione: number | null
  pareggiate: number | null
  perse: number | null
  gettoni: number | null
  obiettivo: number | null
}
export type Confermati = Numeri & { momento: Momento; a_mano: boolean; data: string }
export type CreditiLetti = {
  momento: Momento
  squadra: number
  crediti: number
  letti_il: string
}
export type MovimentoBonus = {
  squadra: number
  data: string
  causale: string
  importo: number
  operazione: string | null
}
export type DatiLeghe = {
  stagione: { anno: number; nome: string }
  squadre: { id: number; nome: string }[]
  /** L'ultimo file della classifica caricato per ogni momento. */
  file: (Omit<Numeri, 'gettoni' | 'obiettivo'> & { momento: Momento })[]
  confermati: Confermati[]
  crediti: CreditiLetti[]
  /** Obiettivi già dichiarati nell'app, che non si scrivono a mano. */
  obiettivi: { squadra: number; obiettivo: number | null }[]
  movimenti: MovimentoBonus[]
  parametri: Map<string, number>
}

/** I bonus che l'app segnala e che qualcuno deve riportare su Leghe. */
export const NOMI_CAUSALI = {
  gol: 'gol',
  dirigenza: 'dirigenza',
  gettoni: 'gettoni',
  coppa: 'Coppa',
  ulmi: 'ULMI',
  multa: 'multe',
  rettifica: 'rettifiche',
} as const
export type CausaleBonus = keyof typeof NOMI_CAUSALI

export async function leggiDatiLeghe(): Promise<DatiLeghe> {
  const { data: stagione, error } = await supabase
    .from('stagioni')
    .select('anno, nome')
    .eq('stato', 'in_corso')
    .single()
  if (error) throw new Error(spiega(error))
  const [squadre, file, confermati, crediti, obiettivi, movimenti, parametri] = await Promise.all([
    supabase.from('squadre').select('id, nome').order('nome'),
    supabase
      .from('classifiche')
      .select('caricamento, momento, squadra, gol, posizione, pareggiate, perse')
      .eq('stagione', stagione.anno)
      .order('caricamento', { ascending: false }),
    supabase
      .from('dati_leghe')
      .select(
        'momento, squadra, gol, posizione, pareggiate, perse, gettoni, obiettivo, a_mano, data',
      )
      .eq('stagione', stagione.anno),
    supabase
      .from('crediti_leghe')
      .select('momento, squadra, crediti, letti_il')
      .eq('stagione', stagione.anno),
    supabase
      .from('dichiarazioni')
      .select('squadra, obiettivo')
      .eq('stagione', stagione.anno)
      .eq('tipo', 'estiva')
      .eq('stato', 'approvata'),
    supabase
      .from('movimenti')
      .select('squadra, data, causale, importo, operazione')
      .eq('stagione', stagione.anno)
      .in('causale', Object.keys(NOMI_CAUSALI)),
    supabase.from('parametri').select('chiave, valore').eq('stagione', stagione.anno),
  ])
  const errore =
    squadre.error ??
    file.error ??
    confermati.error ??
    crediti.error ??
    obiettivi.error ??
    movimenti.error ??
    parametri.error
  if (errore) throw new Error(spiega(errore))
  const righe = file.data as (DatiLeghe['file'][number] & { caricamento: number })[]
  return {
    stagione: stagione as DatiLeghe['stagione'],
    squadre: squadre.data!,
    file: righe.filter(
      (r) => r.caricamento === righe.find((x) => x.momento === r.momento)!.caricamento,
    ),
    confermati: confermati.data as Confermati[],
    crediti: crediti.data as CreditiLetti[],
    obiettivi: obiettivi.data!,
    movimenti: movimenti.data!,
    parametri: new Map(parametri.data!.map((p) => [p.chiave as string, p.valore as number])),
  }
}

/** I crediti che nasceranno dalla conferma; i conti definitivi li fa il database. */
export function creditiDaDati(d: DatiLeghe, n: Numeri) {
  const p = (chiave: string) => d.parametri.get(chiave) ?? 0
  const accreditati = d.movimenti
    .filter((m) => m.squadra === n.squadra && m.causale === 'gol')
    .reduce((s, m) => s + m.importo, 0)
  const mancato = n.obiettivo !== null && n.posizione !== null && n.posizione > n.obiettivo
  return {
    gol: n.gol * p('bonus_gol') - accreditati,
    dirigenza: mancato
      ? -Math.ceil((p(`dirigenza_${n.obiettivo}`) * p('dirigenza_malus_percento')) / 100)
      : 0,
    gettoni: -(n.gettoni ?? 0) * p('gettone_costo'),
  }
}

/**
 * Che cosa deve trovarsi su Leghe quando si leggono i crediti: a giugno, tutto ciò che l'app ha registrato
 * dopo la lettura di gennaio.
 */
export function daRiportare(d: DatiLeghe, momento: Momento, squadra: number) {
  const gennaio = d.crediti.find((c) => c.momento === 'gennaio')?.letti_il
  const voci = new Map<CausaleBonus, number>()
  for (const m of d.movimenti) {
    if (m.squadra !== squadra) continue
    if (momento === 'gennaio' && m.operazione !== `Dati gennaio ${d.stagione.anno}`) continue
    if (momento === 'giugno' && gennaio && m.data <= gennaio) continue
    // Senza la lettura di gennaio si parte dall'anno nuovo: ciò che è di prima è già su Leghe.
    if (momento === 'giugno' && !gennaio && m.data < `${d.stagione.anno + 1}-01-01`) continue
    const causale = m.causale as CausaleBonus
    voci.set(causale, (voci.get(causale) ?? 0) + m.importo)
  }
  return [...voci].filter(([, importo]) => importo !== 0)
}

export const confermaDati = (momento: Momento, data: string, squadre: Numeri[]) =>
  chiama('dati_leghe_conferma', { p_momento: momento, p_data: data, p_squadre: squadre })
export const annullaDati = (momento: Momento, motivo: string) =>
  chiama('dati_leghe_annulla', { p_momento: momento, p_motivo: motivo })
export const salvaCrediti = (
  momento: Momento,
  letti_il: string,
  crediti: { squadra: number; crediti: number }[],
) => chiama('crediti_leghe_salva', { p_momento: momento, p_letti_il: letti_il, p_crediti: crediti })
