import { chiama, spiega } from '../dati'
import type { InRosa } from '../rose'
import { supabase } from '../supabase'
import { abbina, trovaSquadra } from './abbina'
import { leggiCaricato, leggiNoti, type Caricato, type InApp } from './lista'
import type { NelleRose, SquadraNelFile } from './riconosci'

export type SquadraNota = { id: number; nome: string; nomi: { nome: string }[] }
export type Proprieta = Pick<InRosa, 'giocatore' | 'nome' | 'proprietaria' | 'squadra' | 'prezzo'>
export type DatiConfronto = {
  noti: InApp[]
  squadre: SquadraNota[]
  rose: Proprieta[]
  giaCaricato: Caricato | null
}

export async function leggiSquadre(): Promise<SquadraNota[]> {
  const { data, error } = await supabase
    .from('squadre')
    .select('id, nome, nomi:squadre_nomi(nome)')
    .order('nome')
  if (error) throw new Error(spiega(error))
  return data
}

export async function leggiPerRose(impronta: string): Promise<DatiConfronto> {
  const [noti, squadre, rose, giaCaricato] = await Promise.all([
    leggiNoti(),
    leggiSquadre(),
    supabase
      .from('rose')
      .select('giocatore, nome, proprietaria, squadra, prezzo')
      .order('nome')
      .overrideTypes<Proprieta[], { merge: false }>(),
    leggiCaricato(impronta),
  ])
  if (rose.error) throw new Error(spiega(rose.error))
  return { noti, squadre, rose: rose.data, giaCaricato }
}

/** Una riga del file, con la squadra già riconosciuta. */
type Riga = NelleRose & { squadra: SquadraNota }
export type Caso =
  | { chiave: string; tipo: 'chi_e'; nome: string; squadra: string; candidati: InApp[] }
  | {
      chiave: string
      tipo: 'di_chi'
      nome: string
      offerte: { squadra: SquadraNota; costo: number }[]
    }
  | {
      chiave: string
      tipo: 'prezzo'
      nome: string
      squadra: string
      nellApp: number
      nelFile: number
    }
export type Acquisto = { giocatore: number; nome: string; squadra: SquadraNota; prezzo: number }
export type Prezzo = { giocatore: number; squadra: number; prima: number; prezzo: number }
export type Nota = { chiave: string; nome: string; nota: string }
export type Confronto = {
  /** Impediscono il confronto: vanno risolti altrove. */
  errori: string[]
  uguali: number
  acquisti: Acquisto[]
  prezzi: Prezzo[]
  casi: Caso[]
  /** Differenze che si spiegano con una trattativa, un prestito o uno svincolo: qui non si salvano. */
  altrove: Nota[]
}

/**
 * Le differenze tra il file e le rose dell'app. "risposte" contiene, per ogni caso, il valore scelto:
 * l'id del giocatore, l'id della squadra o il prezzo da tenere. Un caso senza risposta non produce nulla.
 */
export function confrontaRose(
  file: SquadraNelFile[],
  dati: Pick<DatiConfronto, 'noti' | 'squadre' | 'rose'>,
  risposte: Record<string, number>,
): Confronto {
  const esito: Confronto = {
    errori: [],
    uguali: 0,
    acquisti: [],
    prezzi: [],
    casi: [],
    altrove: [],
  }

  const viste = new Map<number, string>()
  const righe: Riga[] = file.flatMap((s) => {
    const squadra = trovaSquadra(s.nome, dati.squadre)
    if (!squadra) {
      esito.errori.push(`${s.nome}: squadra non riconosciuta. Aggiungi il nome in Parametri`)
      return []
    }
    if (viste.has(squadra.id))
      esito.errori.push(`${viste.get(squadra.id)} e ${s.nome} sono la stessa squadra`)
    viste.set(squadra.id, s.nome)
    return s.giocatori.map((g) => ({ ...g, squadra }))
  })
  for (const s of dati.squadre) if (!viste.has(s.id)) esito.errori.push(`${s.nome} non è nel file`)

  const perGiocatore = new Map<number, Riga[]>()
  abbina(righe, dati.noti).forEach((a, i) => {
    const r = righe[i]!
    const nome = r.nome ?? `Id ${r.id}`
    let id = a.stato === 'trovato' ? a.giocatore.id : undefined
    if (a.stato === 'nuovo') {
      esito.errori.push(
        `${nome} (${r.squadra.nome}) non è nell'app: carica prima la lista calciatori`,
      )
    } else if (a.stato === 'da_verificare') {
      const chiave = `chi:${r.squadra.id}:${nome}`
      esito.casi.push({
        chiave,
        tipo: 'chi_e',
        nome,
        squadra: r.squadra.nome,
        candidati: a.candidati,
      })
      id = risposte[chiave]
    }
    if (id !== undefined) perGiocatore.set(id, [...(perGiocatore.get(id) ?? []), r])
  })

  const nomi = new Map(dati.noti.map((g) => [g.id, g.nome]))
  const squadre = new Map(dati.squadre.map((s) => [s.id, s.nome]))
  const inApp = new Map(dati.rose.map((g) => [g.giocatore, g]))
  for (const [id, r] of perGiocatore) {
    const nome = nomi.get(id)!
    const g = inApp.get(id)
    if (new Set(r.map((x) => x.squadra.id)).size < r.length)
      esito.errori.push(`${nome} corrisponde a due righe di ${r[0]!.squadra.nome}`)
    else if (g) confrontaPresente(g, r, squadre, risposte, esito)
    else confrontaNuovo(id, nome, r, risposte, esito)
  }

  // Finché qualche riga non è riconosciuta, chi "manca" potrebbe essere proprio lui.
  const tutteRiconosciute =
    esito.errori.length === 0 && esito.casi.every((c) => c.tipo !== 'chi_e' || c.chiave in risposte)
  if (tutteRiconosciute)
    for (const g of dati.rose)
      if (!perGiocatore.has(g.giocatore))
        esito.altrove.push({
          chiave: `manca:${g.giocatore}`,
          nome: g.nome,
          nota: `Nell'app è di ${squadre.get(g.proprietaria)}, nel file non c'è: svincolo da registrare`,
        })
  return esito
}

function confrontaNuovo(
  id: number,
  nome: string,
  righe: Riga[],
  risposte: Record<string, number>,
  esito: Confronto,
) {
  let scelta: Riga | undefined = righe[0]!
  if (righe.length > 1) {
    const chiave = `di:${id}`
    // Per prima la squadra che lo ha pagato: di solito l'altra lo ha in prestito.
    const offerte = righe.toSorted((a, b) => b.costo - a.costo)
    esito.casi.push({ chiave, tipo: 'di_chi', nome, offerte })
    scelta = righe.find((r) => r.squadra.id === risposte[chiave])
    for (const r of scelta ? righe : [])
      if (r !== scelta)
        esito.altrove.push({
          chiave: `prestito:${id}:${r.squadra.id}`,
          nome,
          nota: `È anche in ${r.squadra.nome}: prestito da registrare`,
        })
  }
  if (scelta)
    esito.acquisti.push({ giocatore: id, nome, squadra: scelta.squadra, prezzo: scelta.costo })
}

function confrontaPresente(
  g: Proprieta,
  righe: Riga[],
  squadre: Map<number, string>,
  risposte: Record<string, number>,
  esito: Confronto,
) {
  const diCasa = righe.filter((r) => r.squadra.id === g.proprietaria || r.squadra.id === g.squadra)
  const altre = righe.filter((r) => !diCasa.includes(r))
  for (const r of altre)
    esito.altrove.push({
      chiave: `passa:${g.giocatore}:${r.squadra.id}`,
      nome: g.nome,
      nota:
        diCasa.length > 0
          ? `Di ${squadre.get(g.proprietaria)}, nel file è anche in ${r.squadra.nome}: prestito da registrare`
          : `Nell'app è di ${squadre.get(g.proprietaria)}, nel file di ${r.squadra.nome}: trattativa da registrare`,
    })
  // Il prezzo si confronta solo con chi lo possiede: chi lo ha in prestito nel file ha costo 0.
  const sua = righe.find((r) => r.squadra.id === g.proprietaria)
  if (sua && sua.costo !== g.prezzo) {
    const chiave = `prezzo:${g.giocatore}`
    esito.casi.push({
      chiave,
      tipo: 'prezzo',
      nome: g.nome,
      squadra: sua.squadra.nome,
      nellApp: g.prezzo,
      nelFile: sua.costo,
    })
    if (risposte[chiave] === sua.costo)
      esito.prezzi.push({
        giocatore: g.giocatore,
        squadra: g.proprietaria,
        prima: g.prezzo,
        prezzo: sua.costo,
      })
  } else if (altre.length === 0) esito.uguali++
}

export const importaRose = (p: {
  file: string
  impronta: string
  data: string | null
  acquisti: Acquisto[]
  prezzi: Prezzo[]
}) =>
  chiama<number>('rose_importa', {
    p_file: p.file,
    p_impronta: p.impronta,
    p_data: p.data,
    p_acquisti: p.acquisti.map((a) => ({
      giocatore: a.giocatore,
      squadra: a.squadra.id,
      prezzo: a.prezzo,
    })),
    p_prezzi: p.prezzi,
  })
