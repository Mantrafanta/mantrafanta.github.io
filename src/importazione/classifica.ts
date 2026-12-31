import { chiama, spiega } from '../dati'
import { supabase } from '../supabase'
import { trovaSquadra } from './abbina'
import { leggiCaricato, type Caricato } from './lista'
import type { InClassifica } from './riconosci'
import { leggiSquadre, type SquadraNota } from './rose'

export type Momento = 'gennaio' | 'giugno'
export type Precedente = { squadra: number; giocate: number; gol: number }
export type DatiClassifica = {
  squadre: SquadraNota[]
  giornate: number
  /** L'ultima classifica caricata in questa stagione; vuota se è la prima. */
  precedente: Precedente[]
  giaCaricato: Caricato | null
}

export async function leggiPerClassifica(impronta: string): Promise<DatiClassifica> {
  const [squadre, stagione, giaCaricato] = await Promise.all([
    leggiSquadre(),
    supabase.from('stagioni').select('anno').eq('stato', 'in_corso').single(),
    leggiCaricato(impronta, 'classifica'),
  ])
  if (stagione.error) throw new Error(spiega(stagione.error))
  const anno = stagione.data.anno as number
  const [parametro, classifiche] = await Promise.all([
    supabase
      .from('parametri')
      .select('valore')
      .eq('stagione', anno)
      .eq('chiave', 'giornate')
      .single(),
    supabase
      .from('classifiche')
      .select('caricamento, squadra, giocate, gol')
      .eq('stagione', anno)
      .order('caricamento', { ascending: false })
      .limit(squadre.length)
      .overrideTypes<(Precedente & { caricamento: number })[], { merge: false }>(),
  ])
  const errore = parametro.error ?? classifiche.error
  if (errore) throw new Error(spiega(errore))
  return { squadre, giornate: parametro.data!.valore, precedente: classifiche.data!, giaCaricato }
}

export type RigaClassifica = Omit<InClassifica, 'squadra'> & { squadra: number; nome: string }
export type Controllo = {
  errori: string[]
  giocate: number
  finita: boolean
  righe: RigaClassifica[]
}

/** Gli stessi controlli del database, per dire prima di confermare che cosa non va. */
export function controllaClassifica(
  file: InClassifica[],
  dati: Pick<DatiClassifica, 'squadre' | 'giornate' | 'precedente'>,
): Controllo {
  const errori: string[] = []
  const righe = file.flatMap(({ squadra: nome, ...numeri }) => {
    const squadra = trovaSquadra(nome, dati.squadre)
    if (squadra) return [{ ...numeri, squadra: squadra.id, nome: squadra.nome }]
    errori.push(`${nome}: squadra non riconosciuta. Aggiungi il nome in Parametri`)
    return []
  })
  for (const s of dati.squadre) {
    const quante = righe.filter((r) => r.squadra === s.id).length
    if (quante !== 1)
      errori.push(quante ? `${s.nome} compare due volte` : `${s.nome} non è nel file`)
  }
  const posizioni = new Set(righe.map((r) => r.posizione))
  if (righe.some((_, i) => !posizioni.has(i + 1)))
    errori.push(`Le posizioni devono andare da 1 a ${righe.length}, tutte diverse`)
  for (const r of righe)
    if (r.vinte + r.pareggiate + r.perse !== r.giocate)
      errori.push(
        `${r.nome}: vittorie, pareggi e sconfitte fanno ${r.vinte + r.pareggiate + r.perse}, ma le giornate giocate sono ${r.giocate}`,
      )

  const giocate = Math.max(0, ...righe.map((r) => r.giocate))
  if (righe.some((r) => r.giocate !== giocate))
    errori.push('Le squadre non hanno giocato lo stesso numero di giornate')
  const somma = (dato: 'vinte' | 'pareggiate' | 'perse') => righe.reduce((t, r) => t + r[dato], 0)
  // Con un altro errore anche questi totali sarebbero sbagliati: meglio dire solo la causa.
  if (errori.length === 0 && (somma('vinte') !== somma('perse') || somma('pareggiate') % 2 !== 0))
    errori.push('Vittorie, pareggi e sconfitte delle squadre non tornano tra loro')
  if (giocate === 0) errori.push('Il campionato non è ancora iniziato')
  if (giocate > dati.giornate)
    errori.push(`Nel file ci sono ${giocate} giornate, ma il campionato ne ha ${dati.giornate}`)

  const vecchie = righe.filter((r) => {
    const prima = dati.precedente.find((p) => p.squadra === r.squadra)
    return prima && (r.giocate < prima.giocate || r.gol < prima.gol)
  })
  if (vecchie.length > 0)
    errori.push(
      `È più vecchia dell'ultima classifica caricata: meno giornate o meno gol per ${vecchie.map((r) => r.nome).join(', ')}`,
    )
  return { errori, giocate, finita: giocate === dati.giornate, righe }
}

export const importaClassifica = (p: {
  file: string
  impronta: string
  momento: Momento
  righe: RigaClassifica[]
}) =>
  chiama<number>('classifica_importa', {
    p_file: p.file,
    p_impronta: p.impronta,
    p_momento: p.momento,
    p_squadre: p.righe.map(({ squadra, posizione, giocate, vinte, pareggiate, perse, gol }) => ({
      squadra,
      posizione,
      giocate,
      vinte,
      pareggiate,
      perse,
      gol,
    })),
  })
