import { leggiCalendario, type Calendario } from './calendario'
import { spiega } from './dati'
import type { InRosa } from './rose'
import { CHIAVI_SLOT, type LimitiSlot } from './slot'
import { supabase } from './supabase'

export type DatiContratti = {
  calendario: Calendario[]
  /** I limiti di ogni stagione, per anno. */
  limiti: Record<number, LimitiSlot>
  contratti: InRosa[]
}

/** I contratti di una squadra, compresi quelli di chi è in prestito altrove. */
export async function leggiContratti(squadra: number): Promise<DatiContratti> {
  const [calendario, parametri, rose] = await Promise.all([
    leggiCalendario(),
    supabase.from('parametri').select('stagione, chiave, valore').in('chiave', CHIAVI_SLOT),
    supabase
      .from('rose')
      .select('*')
      .eq('proprietaria', squadra)
      .not('contratto_al', 'is', null)
      .order('nome')
      .overrideTypes<InRosa[], { merge: false }>(),
  ])
  const errore = parametri.error ?? rose.error
  if (errore) throw new Error(spiega(errore))
  const limiti: Record<number, Record<string, number>> = {}
  for (const p of parametri.data!) (limiti[p.stagione] ??= {})[p.chiave] = p.valore
  return { calendario, limiti: limiti as Record<number, LimitiSlot>, contratti: rose.data! }
}
