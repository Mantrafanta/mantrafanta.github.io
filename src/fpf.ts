import { chiama, spiega } from './dati'
import { supabase } from './supabase'

/** Le voci dell'FPF, nell'ordine in cui si mostrano. Quali movimenti contano lo decide il database. */
export const VOCI_FPF = {
  residuo: 'Residuo di gennaio',
  nba: 'NBA',
  gol: 'Gol',
  coppe: 'Coppa e ULMI',
  trattativa: 'Trattative',
  dirigenza: 'Obiettivo mancato',
  gettoni: 'Gettoni',
  altro: 'Multe e rettifiche',
} as const
export type VoceFpf = keyof typeof VOCI_FPF
export const vociFpf = Object.keys(VOCI_FPF) as VoceFpf[]

export type RigaFpf = {
  squadra: number
  voci: Partial<Record<VoceFpf, number>>
  totale: number
  /** Fattore casa della stagione che finisce. */
  prima: number
  /** Fattore casa della stagione che comincia. */
  dopo: number
}
export type Fpf = {
  /** La stagione che finisce: il fattore casa vale in quella dopo. */
  stagione: number
  /** Si contano i movimenti dopo questo giorno, quello in cui si sono letti i crediti di gennaio. */
  dal: string
  /** Il giorno dell'asta, compreso. */
  al: string
  confermato: boolean
  /** Che cosa manca per confermarlo. */
  manca: string[]
  righe: RigaFpf[]
  /** Per ogni movimento contato, la sua voce. */
  movimenti: Record<number, VoceFpf>
}
export type DatiFpf = Fpf & { squadre: Map<number, string> }

export const nomeStagione = (anno: number) => `${anno}/${String(anno + 1).slice(2)}`

export async function leggiFpf(): Promise<DatiFpf> {
  const [fpf, { data, error }] = await Promise.all([
    chiama<Fpf>('fpf_leggi'),
    supabase.from('squadre').select('id, nome'),
  ])
  if (error) throw new Error(spiega(error))
  return { ...fpf, squadre: new Map(data.map((s) => [s.id as number, s.nome as string])) }
}

export const confermaFpf = (righe: RigaFpf[]) =>
  chiama('fpf_conferma', { p_totali: righe.map(({ squadra, totale }) => ({ squadra, totale })) })
export const annullaFpf = (motivo: string) => chiama('fpf_annulla', { p_motivo: motivo })
