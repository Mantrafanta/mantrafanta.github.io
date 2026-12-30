import { spiega } from './dati'
import type { InRosa } from './rose'
import { supabase } from './supabase'

export type Scheda = {
  nome: string
  ruoli: string[]
  serie_a: string | null
  nato_il: string | null
  /** Vuoto se oggi non è in nessuna rosa. */
  oggi: InRosa | null
  costi: { conferma: number | null; svincolo: number | null } | null
  /** Percentuali della stagione in corso. */
  percento: { conferma: number; svincolo: number } | null
  fvm: { valore: number; momento: string; data: string }[]
  passaggi: { id: number; squadra: string; prezzo: number; dal: string | null; al: string | null }[]
  squadre: Record<number, string>
}

/** Restituisce null se il giocatore non esiste. */
export async function leggiScheda(id: number): Promise<Scheda | null> {
  const [giocatore, oggi, costi, fvm, passaggi, squadre, stagione, parametri] = await Promise.all([
    supabase.from('giocatori').select('nome, ruoli, serie_a, nato_il').eq('id', id).maybeSingle(),
    supabase.from('rose').select('*').eq('giocatore', id).maybeSingle(),
    supabase.from('costi').select('conferma, svincolo').eq('giocatore', id).maybeSingle(),
    supabase
      .from('fvm')
      .select('valore, fotografia:fotografie(data, momento)')
      .eq('giocatore', id)
      .overrideTypes<
        { valore: number; fotografia: { data: string; momento: string } }[],
        { merge: false }
      >(),
    supabase
      .from('tesseramenti')
      .select('id, squadra, prezzo, dal, al')
      .eq('giocatore', id)
      .order('id', { ascending: false }),
    supabase.from('squadre').select('id, nome'),
    supabase.from('stagioni').select('anno').eq('stato', 'in_corso').single(),
    supabase
      .from('parametri')
      .select('stagione, chiave, valore')
      .in('chiave', ['conferma_percento', 'svincolo_percento']),
  ])
  const errore = [giocatore, oggi, costi, fvm, passaggi, squadre, stagione, parametri].find(
    (r) => r.error,
  )?.error
  if (errore) throw new Error(spiega(errore))
  if (!giocatore.data) return null

  const nomi = Object.fromEntries(squadre.data!.map((s) => [s.id, s.nome]))
  const parametro = (chiave: string) =>
    parametri.data!.find((p) => p.stagione === stagione.data!.anno && p.chiave === chiave)?.valore
  return {
    ...giocatore.data,
    oggi: oggi.data as InRosa | null,
    costi: costi.data,
    percento: {
      conferma: parametro('conferma_percento'),
      svincolo: parametro('svincolo_percento'),
    },
    fvm: fvm
      .data!.map((f) => ({ valore: f.valore, ...f.fotografia }))
      .toSorted((a, b) => b.data.localeCompare(a.data)),
    passaggi: passaggi.data!.map((t) => ({ ...t, squadra: nomi[t.squadra] ?? '' })),
    squadre: nomi,
  }
}

/** Anni compiuti a una certa data, di solito oggi. */
export function eta(natoIl: string, giorno = new Date()) {
  const [a, m, g] = natoIl.split('-').map(Number) as [number, number, number]
  const compiuti =
    giorno.getMonth() + 1 > m || (giorno.getMonth() + 1 === m && giorno.getDate() >= g)
  return giorno.getFullYear() - a - (compiuti ? 0 : 1)
}
