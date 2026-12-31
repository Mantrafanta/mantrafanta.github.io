import { chiama, spiega } from '../dati'
import type { Reparto } from '../rose'
import { supabase } from '../supabase'
import { abbina } from './abbina'
import type { NellaLista } from './riconosci'

export type InApp = {
  id: number
  nome: string
  reparto: Reparto
  ruoli: string[]
  serie_a: string | null
}
export type Caricato = { tipo: string; file: string; creato_il: string }
export type DatiLista = { noti: InApp[]; inRosa: Set<number>; giaCaricato: Caricato | null }

const PAGINA = 1000 // il massimo che il database restituisce in una volta

export async function leggiNoti() {
  const noti: InApp[] = []
  for (;;) {
    const { data, error } = await supabase
      .from('giocatori')
      .select('id, nome, reparto, ruoli, serie_a')
      .order('id')
      .range(noti.length, noti.length + PAGINA - 1)
      .overrideTypes<InApp[], { merge: false }>()
    if (error) throw new Error(spiega(error))
    noti.push(...data)
    if (data.length < PAGINA) return noti
  }
}

export async function leggiCaricato(impronta: string, tipo: 'lista' | 'rose' | 'classifica') {
  const { data, error } = await supabase
    .from('caricamenti')
    .select('tipo, file, creato_il')
    .eq('impronta', impronta)
    .eq('tipo', tipo)
    .is('annullato_il', null)
    .order('id', { ascending: false })
    .limit(1)
    .overrideTypes<Caricato[], { merge: false }>()
  if (error) throw new Error(spiega(error))
  return data[0] ?? null
}

export async function leggiPerLista(impronta: string): Promise<DatiLista> {
  const [noti, rose, giaCaricato] = await Promise.all([
    leggiNoti(),
    supabase
      .from('rose')
      .select('giocatore')
      .overrideTypes<{ giocatore: number }[], { merge: false }>(),
    leggiCaricato(impronta, 'lista'),
  ])
  if (rose.error) throw new Error(spiega(rose.error))
  return { noti, inRosa: new Set(rose.data.map((g) => g.giocatore)), giaCaricato }
}

export type Modifica = { id: number; nome: string; cambi: string[] }
export type Caso = { id: number; nelFile: NellaLista; nellApp: InApp; perche: string }
export type Differenze = {
  nuovi: NellaLista[]
  modificati: Modifica[]
  usciti: InApp[]
  casi: Caso[]
}
type DaSalvare = InApp & { fvm: number | null }

/** Chi ha l'asterisco "fuori lista" non è più in Serie A. */
const comeInApp = (g: NellaLista): InApp => ({
  id: g.id,
  nome: g.nome,
  reparto: g.reparto,
  ruoli: g.ruoli,
  serie_a: g.fuoriLista ? null : g.serie_a,
})
const stessiRuoli = (a: string[], b: string[]) =>
  a.length === b.length && a.every((r) => b.includes(r))

/**
 * Le differenze tra la lista e l'app, e le righe da salvare.
 * "risposte" dice, per id nel file, se un caso dubbio va accettato: senza risposta resta aperto.
 */
export function confrontaLista(
  lista: NellaLista[],
  noti: InApp[],
  risposte: Record<number, boolean>,
) {
  const esito: Differenze = { nuovi: [], modificati: [], usciti: [], casi: [] }
  const daSalvare = new Map<number, DaSalvare>()
  const lasciati: InApp[] = []
  const perId = new Map(noti.map((g) => [g.id, g]))

  abbina(lista, noti).forEach((a, i) => {
    const g = lista[i]!
    if (a.stato === 'da_verificare') {
      esito.casi.push({ id: g.id, nelFile: g, nellApp: a.candidati[0]!, perche: a.perche })
      if (!risposte[g.id]) {
        // Rifiutato, o ancora aperto: chi è già nell'app non si tocca.
        lasciati.push(...a.candidati)
        return
      }
    }
    const prima = perId.get(g.id)
    const dopo = comeInApp(g)
    if (!prima) esito.nuovi.push(g)
    else {
      if (stessiRuoli(prima.ruoli, dopo.ruoli)) dopo.ruoli = prima.ruoli
      if (prima.serie_a !== null && dopo.serie_a === null) esito.usciti.push(prima)
      const cambi = descriviCambi(prima, dopo)
      if (cambi.length > 0) esito.modificati.push({ id: g.id, nome: dopo.nome, cambi })
    }
    daSalvare.set(g.id, { ...dopo, fvm: g.fvm })
  })
  for (const g of lasciati) if (!daSalvare.has(g.id)) daSalvare.set(g.id, { ...g, fvm: null })
  esito.usciti.push(...noti.filter((g) => g.serie_a !== null && !daSalvare.has(g.id)))
  return { ...esito, daSalvare: [...daSalvare.values()] }
}

function descriviCambi(prima: InApp, dopo: InApp) {
  const cambi: string[] = []
  if (prima.nome !== dopo.nome) cambi.push(`nome: prima ${prima.nome}`)
  if (dopo.serie_a !== null && prima.serie_a !== dopo.serie_a)
    cambi.push(`squadra: ${prima.serie_a ?? 'nessuna'} → ${dopo.serie_a}`)
  if (prima.ruoli !== dopo.ruoli)
    cambi.push(`ruoli: ${prima.ruoli.join('/')} → ${dopo.ruoli.join('/')}`)
  if (prima.reparto !== dopo.reparto) cambi.push(`reparto: ${prima.reparto} → ${dopo.reparto}`)
  return cambi
}

export type Momento = 'giugno' | 'agosto'
export const importaLista = (p: {
  file: string
  impronta: string
  giocatori: DaSalvare[]
  momento: Momento | null
  data: string | null
}) =>
  chiama<number>('lista_importa', {
    p_file: p.file,
    p_impronta: p.impronta,
    p_giocatori: p.giocatori,
    p_momento: p.momento,
    p_data: p.data,
  })
