import { chiama, spiega } from './dati'
import { supabase } from './supabase'

export const ARGOMENTI = {
  rose: 'Rose',
  contratti: 'Contratti',
  trattative: 'Trattative',
  svincoli: 'Clausole',
  nba: 'NBA',
  fpf: 'FPF',
  bonus: 'Bonus',
  cassa: 'Cassa',
} as const
export type Argomento = keyof typeof ARGOMENTI

export type Stagione = {
  anno: number
  nome: string
  stato: 'preparazione' | 'in_corso' | 'chiusa'
}
export type Definizione = {
  chiave: string
  argomento: Argomento
  nome: string
  unita: string
  passo: number
  minimo: number
  massimo: number
  regola: string | null
}
export type SquadraConNomi = { id: number; nome: string; nomi: { id: number; nome: string }[] }
export type DatiParametri = {
  stagioni: Stagione[]
  definizioni: Definizione[]
  valori: { stagione: number; chiave: string; valore: number }[]
  squadre: SquadraConNomi[]
}

/** Restano nel database, ma gli svincoli si fanno su Leghe e nessun calcolo dell'app li usa. */
const SU_LEGHE = ['svincolo_percento', 'svincolo_estero_percento']

export async function leggiParametri(): Promise<DatiParametri> {
  const [stagioni, definizioni, valori, squadre] = await Promise.all([
    supabase.from('stagioni').select('anno, nome, stato').order('anno'),
    supabase
      .from('parametri_definizioni')
      .select('chiave, argomento, nome, unita, passo, minimo, massimo, regola')
      .order('ordine'),
    supabase.from('parametri').select('stagione, chiave, valore'),
    supabase
      .from('squadre')
      .select('id, nome, nomi:squadre_nomi(id, nome)')
      .order('nome')
      .order('nome', { referencedTable: 'squadre_nomi' }),
  ])
  const errore = stagioni.error ?? definizioni.error ?? valori.error ?? squadre.error
  if (errore) throw new Error(spiega(errore))
  return {
    stagioni: stagioni.data!,
    definizioni: definizioni.data!.filter((d) => !SU_LEGHE.includes(d.chiave)),
    valori: valori.data!,
    squadre: squadre.data!,
  }
}

/** Gli euro sono salvati in centesimi, ma si leggono e si scrivono in euro. */
const divisore = (d: Definizione) => (d.unita === 'centesimi' ? 100 : 1)
export const daMostrare = (d: Definizione, valore: number) => valore / divisore(d)
export const daSalvare = (d: Definizione, scritto: string) =>
  Math.round(Number(scritto) * divisore(d) * 1000) / 1000
export const nomeUnita = (d: Definizione) =>
  ({ centesimi: 'euro', percento: '%' })[d.unita] ?? d.unita

export const modificaParametri = (
  stagione: number,
  valori: Record<string, number | null>,
  motivo: string,
) => chiama('parametri_modifica', { p_stagione: stagione, p_valori: valori, p_motivo: motivo })
export const preparaStagione = () => chiama<number>('stagione_prepara')
export const rinominaSquadra = (squadra: number, nome: string) =>
  chiama('squadra_rinomina', { p_squadra: squadra, p_nome: nome })
export const aggiungiNome = (squadra: number, nome: string) =>
  chiama('squadra_nome_aggiungi', { p_squadra: squadra, p_nome: nome })
export const togliNome = (nome: number) => chiama('squadra_nome_togli', { p_nome: nome })
