import { chiama, spiega } from '../dati'
import { supabase } from '../supabase'
import type { Caricato } from './lista'

export type Caricamento = Caricato & { id: number; annullato_il: string | null }

export async function leggiStorico() {
  const { data, error } = await supabase
    .from('caricamenti')
    .select('id, tipo, file, creato_il, annullato_il')
    .order('id', { ascending: false })
    .overrideTypes<Caricamento[], { merge: false }>()
  if (error) throw new Error(spiega(error))
  return data
}

/** Per ogni tipo si annulla solo l'ultimo ancora valido: gli altri vengono prima di dati più recenti. */
export function annullabili(storico: Caricamento[]) {
  const ultimi = new Map<string, number>()
  for (const c of storico)
    if (!c.annullato_il) ultimi.set(c.tipo, Math.max(c.id, ultimi.get(c.tipo) ?? 0))
  return new Set(ultimi.values())
}

export const annulla = (id: number) => chiama('caricamento_annulla', { p_caricamento: id })
