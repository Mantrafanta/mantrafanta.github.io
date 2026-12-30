import { chiama, spiega } from './dati'
import { supabase } from './supabase'

export type RigaNba = {
  squadra: number
  posizione: number
  valore_rosa: number
  crediti: number
  /** Dalla tabella del regolamento, secondo la posizione. */
  base: number
  /** Uguale per tutti, salvo un credito in più alle ultime se la divisione non è esatta. */
  quota: number
  importo: number
}
export type DatiNba = {
  stagione: { anno: number; nome: string }
  squadre: Map<number, string>
  obiettivo: number
  confermato: boolean
  /** Che cosa manca per calcolarlo; vuoto se c'è tutto. */
  manca: string | null
  /** Per posizione. */
  righe: RigaNba[]
  /** Chi doveva valere il FVM di giugno ma non è più in lista: conta il prezzo. */
  senza_fvm: string[]
}

export async function leggiNba(): Promise<DatiNba> {
  const { data: stagione, error } = await supabase
    .from('stagioni')
    .select('anno, nome')
    .eq('stato', 'in_corso')
    .single()
  if (error) throw new Error(spiega(error))
  const [squadre, righe, obiettivo] = await Promise.all([
    supabase.from('squadre').select('id, nome'),
    supabase
      .from('nba')
      .select('squadra, posizione, valore_rosa, crediti, base, quota, importo')
      .eq('stagione', stagione.anno)
      .order('posizione'),
    supabase
      .from('parametri')
      .select('valore')
      .eq('stagione', stagione.anno)
      .eq('chiave', 'nba_obiettivo')
      .single(),
  ])
  const errore = squadre.error ?? righe.error ?? obiettivo.error
  if (errore) throw new Error(spiega(errore))
  const confermato = righe.data!.length > 0
  return {
    stagione: stagione as DatiNba['stagione'],
    squadre: new Map(squadre.data!.map((s) => [s.id as number, s.nome as string])),
    obiettivo: obiettivo.data!.valore as number,
    confermato,
    ...(confermato
      ? { manca: null, righe: righe.data as RigaNba[], senza_fvm: [] }
      : await chiama<Pick<DatiNba, 'manca' | 'righe' | 'senza_fvm'>>('nba_anteprima')),
  }
}

/** Il valore della Lega prima dell'NBA: rose e crediti residui. */
export const totaleLega = (righe: RigaNba[]) =>
  righe.reduce((s, r) => s + r.valore_rosa + r.crediti, 0)

export const confermaNba = (righe: RigaNba[]) =>
  chiama('nba_conferma', {
    p_importi: righe.map(({ squadra, importo }) => ({ squadra, importo })),
  })
export const annullaNba = (motivo: string) => chiama('nba_annulla', { p_motivo: motivo })
