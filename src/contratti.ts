import { leggiCalendario, type Calendario } from './calendario'
import { chiama, spiega } from './dati'
import { leggiApprovate, leggiRichieste, type Dichiarazione } from './dichiarazioni'
import type { InRosa } from './rose'
import { CHIAVI_SLOT, type LimitiSlot } from './slot'
import { supabase } from './supabase'

export type DatiContratti = {
  calendario: Calendario[]
  /** I limiti di ogni stagione, per anno. */
  limiti: Record<number, LimitiSlot>
  contratti: InRosa[]
  /** Chi è di questa squadra e non ha un contratto. */
  senza: InRosa[]
  /** Le richieste di contratti nuovi di questa squadra, dalla più recente. */
  nuovi: Dichiarazione[]
  /** Le dichiarazioni estive approvate di tutta la Lega, dell'ultima stagione che ne ha. */
  approvate: (Dichiarazione & { nome: string })[]
}

/** I contratti di una squadra, compresi quelli di chi è in prestito altrove. */
export async function leggiContratti(squadra: number): Promise<DatiContratti> {
  const [calendario, parametri, rose, approvate, squadre, nuovi] = await Promise.all([
    leggiCalendario(),
    supabase.from('parametri').select('stagione, chiave, valore').in('chiave', CHIAVI_SLOT),
    supabase
      .from('rose')
      .select('*')
      .eq('proprietaria', squadra)
      .order('nome')
      .overrideTypes<InRosa[], { merge: false }>(),
    leggiApprovate(),
    supabase.from('squadre').select('id, nome'),
    leggiRichieste('contratto'),
  ])
  const errore = parametri.error ?? rose.error ?? squadre.error
  if (errore) throw new Error(spiega(errore))
  const limiti: Record<number, Record<string, number>> = {}
  for (const p of parametri.data!) (limiti[p.stagione] ??= {})[p.chiave] = p.valore
  const nomi = new Map(squadre.data!.map((s) => [s.id as number, s.nome as string]))
  return {
    calendario,
    limiti: limiti as Record<number, LimitiSlot>,
    contratti: rose.data!.filter((g) => g.contratto_al),
    senza: rose.data!.filter((g) => !g.contratto_al),
    nuovi: nuovi.filter((d) => d.squadra === squadra),
    approvate: approvate
      .map((d) => ({ ...d, nome: nomi.get(d.squadra)! }))
      .toSorted((a, b) => a.nome.localeCompare(b.nome, 'it')),
  }
}

/** Quando scade un contratto dichiarato in una stagione: un "3 ANNI" vale anche per la successiva. */
export const scadenzaContratto = (stagione: number, anni: number) => `${stagione + anni - 1}-06-30`

export const chiediContratto = (giocatore: number, anni: number) =>
  chiama<number>('contratto_richiedi', { p_giocatore: giocatore, p_anni: anni })
