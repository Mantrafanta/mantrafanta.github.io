import { chiama, spiega } from './dati'
import { dataEstesa } from './formato'
import { oggi } from './prestiti'
import { supabase } from './supabase'

export type SessioneMercato = {
  id: number
  nome: string
  /** Primo giorno di mercato aperto. */
  dal: string
  /** Ultimo giorno, compreso; vuoto se non è ancora deciso. */
  al: string | null
}

export async function leggiSessioni(): Promise<SessioneMercato[]> {
  const { data, error } = await supabase
    .from('sessioni')
    .select('id, nome, dal, al')
    .order('dal', { ascending: false })
  if (error) throw new Error(spiega(error))
  return data
}

export const salvaSessione = (s: Omit<SessioneMercato, 'id'> & { id: number | null }) =>
  chiama<number>('sessione_salva', {
    p_sessione: s.id,
    p_nome: s.nome,
    p_dal: s.dal,
    p_al: s.al,
  })
export const eliminaSessione = (id: number) => chiama('sessione_elimina', { p_sessione: id })

export type Stato = 'in programma' | 'aperta' | 'chiusa'
export const stato = (s: Pick<SessioneMercato, 'dal' | 'al'>, giorno = oggi()): Stato =>
  giorno < s.dal ? 'in programma' : s.al && giorno > s.al ? 'chiusa' : 'aperta'

export const periodo = (s: Pick<SessioneMercato, 'dal' | 'al'>) =>
  s.al ? `dal ${dataEstesa(s.dal)} al ${dataEstesa(s.al)}` : `dal ${dataEstesa(s.dal)}`

/** La sessione aperta oggi e la prossima in programma. */
export function situazione(sessioni: SessioneMercato[], giorno = oggi()) {
  return {
    aperta: sessioni.find((s) => stato(s, giorno) === 'aperta'),
    prossima: sessioni
      .filter((s) => stato(s, giorno) === 'in programma')
      .toSorted((a, b) => a.dal.localeCompare(b.dal))[0],
  }
}
