import { chiama, spiega } from '../dati'
import { dataEstesa } from '../formato'
import { oggi, type Periodo } from '../prestiti'
import type { InRosa } from '../rose'
import { supabase } from '../supabase'
import type { Trattativa } from '../trattative'
import { abbina, trovaSquadra } from './abbina'
import { leggiCaricato, leggiNoti, type Caricato, type InApp } from './lista'
import type { NelleRose, SquadraNelFile } from './riconosci'

export type SquadraNota = { id: number; nome: string; nomi: { nome: string }[] }
export type Proprieta = Pick<InRosa, 'giocatore' | 'nome' | 'proprietaria' | 'squadra' | 'prezzo'>
/** Una trattativa proposta o approvata: spiega perché l'app e il file non coincidono. */
export type Registrata = Pick<
  Trattativa,
  'id' | 'proponente' | 'altra' | 'stato' | 'effetto_il'
> & {
  giocatori: Pick<Trattativa['giocatori'][number], 'giocatore' | 'da' | 'prestito_al'>[]
}
/** Uno svincolo inviato o approvato: spiega chi manca, chi c'è ancora e chi è entrato al suo posto. */
export type SvincoloRegistrato = {
  id: number
  squadra: number
  stato: 'inviata' | 'approvata'
  decisa_il: string | null
  giocatori: { giocatore: number; come: 'svincolo' | 'sostituto' }[]
}
export type DatiConfronto = {
  noti: InApp[]
  squadre: SquadraNota[]
  rose: Proprieta[]
  /** Dalla più recente. */
  registrate: Registrata[]
  /** Dal più recente. */
  svincoli: SvincoloRegistrato[]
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
  const [noti, squadre, rose, registrate, svincoli, giaCaricato] = await Promise.all([
    leggiNoti(),
    leggiSquadre(),
    supabase
      .from('rose')
      .select('giocatore, nome, proprietaria, squadra, prezzo')
      .order('nome')
      .overrideTypes<Proprieta[], { merge: false }>(),
    supabase
      .from('trattative')
      .select(
        'id, proponente, altra, stato, effetto_il, giocatori:trattative_giocatori(giocatore, da, prestito_al)',
      )
      .in('stato', ['proposta', 'approvata'])
      .order('id', { ascending: false })
      .overrideTypes<Registrata[], { merge: false }>(),
    supabase
      .from('dichiarazioni')
      .select('id, squadra, stato, decisa_il, giocatori:dichiarazioni_giocatori(giocatore, come)')
      .eq('tipo', 'svincolo')
      .in('stato', ['inviata', 'approvata'])
      .order('id', { ascending: false })
      .overrideTypes<SvincoloRegistrato[], { merge: false }>(),
    leggiCaricato(impronta),
  ])
  const errore = rose.error ?? registrate.error ?? svincoli.error
  if (errore) throw new Error(spiega(errore))
  return {
    noti,
    squadre,
    rose: rose.data!,
    registrate: registrate.data!,
    svincoli: svincoli.data!,
    giaCaricato,
  }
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
  | { chiave: string; tipo: 'prestito'; nome: string; di: string; a: string }
  | { chiave: string; tipo: 'svincolato'; nome: string; squadra: string; il: string }
export type Acquisto = { giocatore: number; nome: string; squadra: SquadraNota; prezzo: number }
export type Prezzo = { giocatore: number; squadra: number; prima: number; prezzo: number }
export type Prestito = {
  chiave: string
  giocatore: number
  nome: string
  di: string
  a: SquadraNota
}
export type Nota = {
  chiave: string
  nome: string
  nota: string
  trattativa?: number
  /** Lo svincolo già registrato. */
  svincolo?: number
  /** Il giocatore da svincolare. */
  svincola?: number
}
export type Confronto = {
  /** Impediscono il confronto: vanno risolti altrove. */
  errori: string[]
  uguali: number
  acquisti: Acquisto[]
  prezzi: Prezzo[]
  prestiti: Prestito[]
  casi: Caso[]
  /** Differenze che si spiegano con una trattativa, un prestito o uno svincolo: qui non si salvano. */
  altrove: Nota[]
}

/** Risposte a un prestito proposto o a un ritorno dopo uno svincolo. */
export const SI = 1
export const NO = 0

/**
 * Le differenze tra il file e le rose dell'app. "risposte" contiene, per ogni caso, il valore scelto:
 * l'id del giocatore, l'id della squadra, il prezzo da tenere, sì o no. Un caso senza risposta non produce nulla.
 */
export function confrontaRose(
  file: SquadraNelFile[],
  dati: Pick<DatiConfronto, 'noti' | 'squadre' | 'rose' | 'registrate' | 'svincoli'>,
  risposte: Record<string, number>,
): Confronto {
  const esito: Confronto = {
    errori: [],
    uguali: 0,
    acquisti: [],
    prezzi: [],
    prestiti: [],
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
    else if (g) confrontaPresente(g, r, squadre, dati.registrate, risposte, esito)
    else if (!spiegaSvincolo(id, nome, r, dati.svincoli, risposte, esito))
      confrontaNuovo(id, nome, r, risposte, esito)
  }

  // Finché qualche riga non è riconosciuta, chi "manca" potrebbe essere proprio lui.
  const tutteRiconosciute =
    esito.errori.length === 0 && esito.casi.every((c) => c.tipo !== 'chi_e' || c.chiave in risposte)
  if (tutteRiconosciute)
    for (const g of dati.rose)
      if (!perGiocatore.has(g.giocatore)) {
        const inAttesa = dati.svincoli.find((x) => x.stato === 'inviata' && ha(x, g, 'svincolo'))
        esito.altrove.push({
          chiave: `manca:${g.giocatore}`,
          nome: g.nome,
          ...(inAttesa
            ? { nota: 'Nel file non c’è: il suo svincolo è da approvare', svincolo: inAttesa.id }
            : {
                nota: `Nell'app è di ${squadre.get(g.proprietaria)}, nel file non c'è: svincolo da registrare`,
                svincola: g.giocatore,
              }),
        })
      }
  return esito
}

const ha = (
  x: SvincoloRegistrato,
  g: { giocatore: number },
  come: SvincoloRegistrato['giocatori'][number]['come'],
) => x.giocatori.some((y) => y.giocatore === g.giocatore && y.come === come)

/** Chi è nel file ma non nell'app per colpa di uno svincolo. Falso se è un acquisto come gli altri. */
function spiegaSvincolo(
  giocatore: number,
  nome: string,
  righe: Riga[],
  svincoli: SvincoloRegistrato[],
  risposte: Record<string, number>,
  esito: Confronto,
) {
  const [riga] = righe
  const suoi = righe.length === 1 ? svincoli.filter((x) => x.squadra === riga!.squadra.id) : []
  const entra = suoi.find((x) => x.stato === 'inviata' && ha(x, { giocatore }, 'sostituto'))
  if (entra) {
    esito.altrove.push({
      chiave: `sostituto:${giocatore}`,
      nome,
      nota: 'È il sostituto di uno svincolo da approvare: entra in rosa con quello',
      svincolo: entra.id,
    })
    return true
  }
  const uscito = suoi.find((x) => x.stato === 'approvata' && ha(x, { giocatore }, 'svincolo'))
  if (!uscito) return false
  const chiave = `svincolato:${giocatore}`
  const il = dataEstesa(uscito.decisa_il!)
  esito.casi.push({ chiave, tipo: 'svincolato', nome, squadra: riga!.squadra.nome, il })
  if (risposte[chiave] === NO)
    esito.altrove.push({
      chiave,
      nome,
      nota: `Svincolato il ${il}, ma nel file c’è ancora: va tolto anche su Leghe`,
      svincolo: uscito.id,
    })
  return risposte[chiave] !== SI
}

/** Chi è in due squadre gioca dove costa 0. Il file non lo dice apertamente: decide l'admin. */
function proponiPrestito(
  giocatore: number,
  nome: string,
  di: string,
  a: SquadraNota,
  risposte: Record<string, number>,
  esito: Confronto,
) {
  const chiave = `prestito:${giocatore}`
  esito.casi.push({ chiave, tipo: 'prestito', nome, di, a: a.nome })
  if (risposte[chiave] === SI) esito.prestiti.push({ chiave, giocatore, nome, di, a })
  if (risposte[chiave] === NO)
    esito.altrove.push({
      chiave,
      nome,
      nota: `Di ${di}, nel file è anche in ${a.nome}: prestito non registrato`,
    })
}

function confrontaNuovo(
  id: number,
  nome: string,
  righe: Riga[],
  risposte: Record<string, number>,
  esito: Confronto,
) {
  let scelta: Riga | undefined = righe[0]!
  const [pagata, gratis] = righe.toSorted((a, b) => b.costo - a.costo)
  if (righe.length === 2 && pagata!.costo > 0 && gratis!.costo === 0) {
    scelta = pagata!
    proponiPrestito(id, nome, scelta.squadra.nome, gratis!.squadra, risposte, esito)
  } else if (righe.length > 1) {
    const chiave = `di:${id}`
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

/** La trattativa che spiega perché nel file il giocatore è di un'altra squadra. */
function spiegazione(
  g: Proprieta,
  altra: SquadraNota,
  soloLi: boolean,
  registrate: Registrata[],
): Pick<Nota, 'nota' | 'trattativa'> | undefined {
  const giorno = oggi()
  for (const t of registrate) {
    const x = t.giocatori.find((y) => y.giocatore === g.giocatore)
    if (!x || ![t.proponente, t.altra].includes(altra.id)) continue
    const a = x.da === t.proponente ? t.altra : t.proponente
    const con = (nota: string) => ({ nota, trattativa: t.id })
    const come = x.prestito_al ? 'In prestito' : 'Passa'
    if (a === altra.id && [g.proprietaria, g.squadra].includes(x.da)) {
      if (t.stato === 'proposta')
        return con(`${come} a ${altra.nome} con una trattativa ancora da approvare`)
      if (t.effetto_il && t.effetto_il > giorno)
        return con(`${come} a ${altra.nome} dal ${dataEstesa(t.effetto_il)}: trattativa conclusa`)
      if (x.prestito_al && x.prestito_al < giorno)
        return con(
          `Il prestito a ${altra.nome} è finito il ${dataEstesa(x.prestito_al)}: controlla se Leghe è aggiornato`,
        )
      return undefined
    }
    if (x.da === altra.id && a === g.proprietaria && t.stato === 'approvata')
      return soloLi
        ? con(`Nell'app è arrivato da ${altra.nome}: controlla se Leghe è aggiornato`)
        : undefined
  }
  return undefined
}

function confrontaPresente(
  g: Proprieta,
  righe: Riga[],
  squadre: Map<number, string>,
  registrate: Registrata[],
  risposte: Record<string, number>,
  esito: Confronto,
) {
  const diCasa = righe.filter((r) => r.squadra.id === g.proprietaria || r.squadra.id === g.squadra)
  const altre = righe.filter((r) => !diCasa.includes(r))
  const [altra] = altre
  const nota = altra && spiegazione(g, altra.squadra, diCasa.length === 0, registrate)
  if (altre.length === 1 && nota)
    esito.altrove.push({
      chiave: `passa:${g.giocatore}:${altra!.squadra.id}`,
      nome: g.nome,
      ...nota,
    })
  else if (
    altre.length === 1 &&
    altra!.costo === 0 &&
    diCasa.length > 0 &&
    g.squadra === g.proprietaria
  )
    proponiPrestito(
      g.giocatore,
      g.nome,
      squadre.get(g.proprietaria)!,
      altra!.squadra,
      risposte,
      esito,
    )
  else
    for (const r of altre)
      esito.altrove.push({
        chiave: `passa:${g.giocatore}:${r.squadra.id}`,
        nome: g.nome,
        nota:
          diCasa.length > 0
            ? `Di ${squadre.get(g.proprietaria)}, nel file è anche in ${r.squadra.nome}: da verificare`
            : `Nell'app è di ${squadre.get(g.proprietaria)}, nel file di ${r.squadra.nome}: trattativa o prestito da registrare`,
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
  prestiti: (Prestito & Periodo)[]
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
    p_prestiti: p.prestiti.map((x) => ({
      giocatore: x.giocatore,
      squadra: x.a.id,
      dal: x.dal,
      al: x.al,
    })),
  })
