import { chiama, spiega } from '../dati'
import { dataEstesa } from '../formato'
import { oggi, piuGiorni, type Periodo } from '../prestiti'
import type { InRosa } from '../rose'
import { leggiSessioni, type SessioneMercato } from '../sessioni'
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
export type DatiConfronto = {
  noti: InApp[]
  squadre: SquadraNota[]
  rose: Proprieta[]
  /** Dalla più recente. */
  registrate: Registrata[]
  giaCaricato: Caricato | null
  sessioni: SessioneMercato[]
  /** I FVM degli ultimi mesi di giugno, per giocatore. */
  fvmGiugno: Map<number, Set<number>>
}

export async function leggiSquadre(): Promise<SquadraNota[]> {
  const { data, error } = await supabase
    .from('squadre')
    .select('id, nome, nomi:squadre_nomi(nome)')
    .order('nome')
  if (error) throw new Error(spiega(error))
  return data
}

async function leggiFvmGiugno() {
  // Un contratto dura al massimo tre stagioni, e il valore resta anche dopo la scadenza.
  const foto = await supabase
    .from('fotografie')
    .select('data')
    .eq('momento', 'giugno')
    .order('data', { ascending: false })
    .limit(4)
    .overrideTypes<{ data: string }[], { merge: false }>()
  if (foto.error) throw new Error(spiega(foto.error))
  const valori = new Map<number, Set<number>>()
  // Una alla volta e solo chi è in rosa: tutte insieme supererebbero il massimo di righe del database.
  for (const { data: giorno } of foto.data) {
    const { data, error } = await supabase
      .from('fvm')
      .select('giocatore, valore, giocatori!inner(tesseramenti!inner(al))')
      .eq('fotografia', giorno)
      .is('giocatori.tesseramenti.al', null)
      .overrideTypes<{ giocatore: number; valore: number }[], { merge: false }>()
    if (error) throw new Error(spiega(error))
    for (const f of data)
      valori.set(f.giocatore, (valori.get(f.giocatore) ?? new Set()).add(f.valore))
  }
  return valori
}

export async function leggiPerRose(impronta: string): Promise<DatiConfronto> {
  const [noti, squadre, rose, registrate, giaCaricato, sessioni, fvmGiugno] = await Promise.all([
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
    leggiCaricato(impronta, 'rose'),
    leggiSessioni(),
    leggiFvmGiugno(),
  ])
  const errore = rose.error ?? registrate.error
  if (errore) throw new Error(spiega(errore))
  return {
    noti,
    squadre,
    rose: rose.data!,
    registrate: registrate.data!,
    giaCaricato,
    sessioni,
    fvmGiugno,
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
  | { chiave: string; tipo: 'prestito'; nome: string; di: string; a: string }
  | { chiave: string; tipo: 'passato'; nome: string; da: string; a: string }
export type Acquisto = { giocatore: number; nome: string; squadra: SquadraNota; prezzo: number }
/** Chi lascia la squadra che lo possiede: gli svincoli si fanno su Leghe. */
export type Uscita = { giocatore: number; nome: string; squadra: SquadraNota }
/** Il costo giusto è quello di Leghe, tranne per chi ha preso il FVM di giugno. */
export type Prezzo = {
  giocatore: number
  nome: string
  squadra: SquadraNota
  prima: number
  prezzo: number
}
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
}
export type Confronto = {
  /** Impediscono il confronto: vanno risolti altrove. */
  errori: string[]
  uguali: number
  acquisti: Acquisto[]
  uscite: Uscita[]
  prezzi: Prezzo[]
  /** Hanno il FVM di giugno, che esiste solo nell'app: "prezzo" è il costo su Leghe, e non conta. */
  alFvm: Prezzo[]
  prestiti: Prestito[]
  casi: Caso[]
  /** Differenze che si spiegano con una trattativa o un prestito: qui non si salvano. */
  altrove: Nota[]
}

/** Risposte a un prestito proposto o a un cambio di squadra senza trattativa. */
export const SI = 1
export const NO = 0

/**
 * Le differenze tra il file e le rose dell'app. "risposte" contiene, per ogni caso, il valore scelto:
 * l'id del giocatore, l'id della squadra, sì o no. Un caso senza risposta non produce nulla.
 */
export function confrontaRose(
  file: SquadraNelFile[],
  dati: Pick<DatiConfronto, 'noti' | 'squadre' | 'rose' | 'registrate' | 'fvmGiugno'>,
  risposte: Record<string, number>,
  /** Gli id nella lista calciatori, se le rose vengono da lì: chi non c'è non è per forza uscito. */
  presenti?: number[],
): Confronto {
  const esito: Confronto = {
    errori: [],
    uguali: 0,
    acquisti: [],
    uscite: [],
    prezzi: [],
    alFvm: [],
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
  const squadre = new Map(dati.squadre.map((s) => [s.id, s]))
  const inApp = new Map(dati.rose.map((g) => [g.giocatore, g]))
  for (const [id, r] of perGiocatore) {
    const nome = nomi.get(id)!
    const g = inApp.get(id)
    if (new Set(r.map((x) => x.squadra.id)).size < r.length)
      esito.errori.push(`${nome} corrisponde a due righe di ${r[0]!.squadra.nome}`)
    else if (g) confrontaPresente(g, r, squadre, dati, risposte, esito)
    else confrontaNuovo(id, nome, r, risposte, esito)
  }

  // Finché qualche riga non è riconosciuta, chi "manca" potrebbe essere proprio lui.
  const tutteRiconosciute =
    esito.errori.length === 0 && esito.casi.every((c) => c.tipo !== 'chi_e' || c.chiave in risposte)
  const nellaLista = presenti && new Set(presenti)
  if (tutteRiconosciute)
    for (const g of dati.rose)
      if (!perGiocatore.has(g.giocatore)) {
        const t = conclusa(g, dati.registrate)
        if (t)
          esito.altrove.push({
            chiave: `manca:${g.giocatore}`,
            nome: g.nome,
            nota: 'Nel file non c’è, ma una trattativa conclusa lo riguarda: da verificare',
            trattativa: t.id,
          })
        else if (nellaLista && !nellaLista.has(g.giocatore))
          esito.altrove.push({
            chiave: `manca:${g.giocatore}`,
            nome: g.nome,
            nota: 'Non è nella lista calciatori, quindi resta in rosa. Se è uscito, carica il file Rose',
          })
        else
          esito.uscite.push({
            giocatore: g.giocatore,
            nome: g.nome,
            squadra: squadre.get(g.proprietaria)!,
          })
      }
  return esito
}

/** Una trattativa già approvata ma non ancora effettiva: le date del giocatore sono fissate. */
const conclusa = (g: Proprieta, registrate: Registrata[]) =>
  registrate.find(
    (t) =>
      t.stato === 'approvata' &&
      (t.effetto_il ?? '') > oggi() &&
      t.giocatori.some((x) => x.giocatore === g.giocatore),
  )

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
  squadre: Map<number, SquadraNota>,
  { registrate, fvmGiugno }: Pick<DatiConfronto, 'registrate' | 'fvmGiugno'>,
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
      squadre.get(g.proprietaria)!.nome,
      altra!.squadra,
      risposte,
      esito,
    )
  else if (altre.length === 1 && diCasa.length === 0 && !conclusa(g, registrate)) {
    const [chiave, da] = [`passato:${g.giocatore}`, squadre.get(g.proprietaria)!]
    esito.casi.push({ chiave, tipo: 'passato', nome: g.nome, da: da.nome, a: altra!.squadra.nome })
    if (risposte[chiave] === SI) {
      esito.uscite.push({ giocatore: g.giocatore, nome: g.nome, squadra: da })
      esito.acquisti.push({
        giocatore: g.giocatore,
        nome: g.nome,
        squadra: altra!.squadra,
        prezzo: altra!.costo,
      })
    }
    if (risposte[chiave] === NO)
      esito.altrove.push({
        chiave,
        nome: g.nome,
        nota: `Nell'app è di ${da.nome}, nel file di ${altra!.squadra.nome}: trattativa o prestito da registrare`,
      })
  } else
    for (const r of altre)
      esito.altrove.push({
        chiave: `passa:${g.giocatore}:${r.squadra.id}`,
        nome: g.nome,
        nota: `Di ${squadre.get(g.proprietaria)!.nome}, nel file è ${diCasa.length > 0 ? 'anche ' : ''}in ${r.squadra.nome}: da verificare`,
      })
  // Il prezzo si confronta solo con chi lo possiede: chi lo ha in prestito nel file ha costo 0.
  const sua = righe.find((r) => r.squadra.id === g.proprietaria)
  if (sua && sua.costo !== g.prezzo) {
    // A giugno contratti e U21 prendono il FVM solo nell'app: su Leghe resta per sempre il costo vecchio.
    const valeIlFvm = fvmGiugno.get(g.giocatore)?.has(g.prezzo)
    if (valeIlFvm && altre.length === 0) esito.uguali++
    esito[valeIlFvm ? 'alFvm' : 'prezzi'].push({
      giocatore: g.giocatore,
      nome: g.nome,
      squadra: sua.squadra,
      prima: g.prezzo,
      prezzo: sua.costo,
    })
  } else if (altre.length === 0) esito.uguali++
}

/**
 * Il giorno da proporre per gli acquisti: oggi, o la chiusura del mercato finito da poco.
 * È solo una proposta: l'admin la vede e può cambiarla.
 */
export function giornoAcquisti(sessioni: SessioneMercato[], giorno = oggi()) {
  const finita = sessioni
    .flatMap((s) => (s.al && s.al < giorno && s.al >= piuGiorni(giorno, -14) ? [s.al] : []))
    .toSorted()
    .at(-1)
  const aperta = sessioni.some((s) => s.dal <= giorno && (!s.al || s.al >= giorno))
  return aperta ? giorno : (finita ?? giorno)
}

export const importaRose = (p: {
  file: string
  impronta: string
  data: string | null
  acquisti: Acquisto[]
  uscite: Uscita[]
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
    p_uscite: p.uscite.map((x) => ({ giocatore: x.giocatore, squadra: x.squadra.id })),
    p_prezzi: p.prezzi.map((x) => ({
      giocatore: x.giocatore,
      squadra: x.squadra.id,
      prima: x.prima,
      prezzo: x.prezzo,
    })),
    p_prestiti: p.prestiti.map((x) => ({
      giocatore: x.giocatore,
      squadra: x.a.id,
      dal: x.dal,
      al: x.al,
    })),
  })
