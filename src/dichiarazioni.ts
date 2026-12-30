import { dichiarazioniAperte, leggiCalendario, type Calendario } from './calendario'
import { chiama, spiega } from './dati'
import { CHIAVI_SLOT, contaSlot, type LimitiSlot } from './slot'
import { supabase } from './supabase'
import type { CasoSvincolo } from './svincoli'

export type StatoDichiarazione = 'bozza' | 'inviata' | 'approvata' | 'respinta' | 'annullata'
/** Perché un giocatore resta; i contratti in corso si aggiungono da soli all'invio. */
export type Come = 'contratto' | 'conferma' | 'estivo' | 'u21'
type Ruolo = Come | 'svincolo' | 'sostituto' | 'clausola'
export type TipoRichiesta = 'estiva' | 'svincolo' | 'contratto' | 'clausole'
export type Dichiarazione = {
  id: number
  tipo: TipoRichiesta
  squadra: number
  stagione: number
  stato: StatoDichiarazione
  /** Piazzamento promesso alla dirigenza, da 1 a 5; vuoto se non chiede il bonus. */
  obiettivo: number | null
  /** Solo per gli svincoli. */
  caso: CasoSvincolo | null
  /** Solo per i contratti nuovi: 2 o 3. */
  anni: number | null
  inviata_il: string | null
  motivo: string | null
  autore: string
  giocatori: { giocatore: number; nome: string; come: Ruolo; importo: number | null }[]
}
/** Chi sarà della squadra il giorno dell'asta, e a che titolo può restare. */
export type Candidato = {
  giocatore: number
  nome: string
  ruoli: string[]
  serie_a: string | null
  prezzo: number
  /** Durata nella stagione che comincia: un "3 ANNI" di oggi è già "2 ANNI". */
  contratto_anni: number | null
  estivo: boolean
  /** Vuoto se manca la data di nascita. */
  u21: boolean | null
  /** Quanto costa confermarlo; vuoto se non si può. */
  conferma: number | null
  conferma_no: string | null
  fvm_giugno: number | null
  fvm_agosto: number | null
}

const COLONNE =
  'id, tipo, squadra, stagione, stato, obiettivo, caso, anni, inviata_il, motivo, chi:utenti!dichiarazioni_autore_fkey(nome), giocatori:dichiarazioni_giocatori(giocatore, come, importo, dati:giocatori(nome))'
type Letta = Omit<Dichiarazione, 'giocatori' | 'autore'> & {
  chi: { nome: string }
  giocatori: (Omit<Dichiarazione['giocatori'][number], 'nome'> & { dati: { nome: string } })[]
}
const pulisci = ({ chi, ...d }: Letta): Dichiarazione => ({
  ...d,
  autore: chi.nome,
  giocatori: d.giocatori
    .map(({ dati, ...g }) => ({ ...g, nome: dati.nome }))
    .toSorted((a, b) => a.nome.localeCompare(b.nome, 'it')),
})

export type Regole = LimitiSlot & {
  /** Bonus dal 1° al 5° posto. */
  bonus: number[]
  malus_percento: number
}
const CHIAVI_BONUS = [1, 2, 3, 4, 5].map((n) => `dirigenza_${n}`)
export async function leggiRegole(stagione: number): Promise<Regole> {
  const { data, error } = await supabase
    .from('parametri')
    .select('chiave, valore')
    .eq('stagione', stagione)
    .in('chiave', [...CHIAVI_SLOT, ...CHIAVI_BONUS, 'dirigenza_malus_percento'])
  if (error) throw new Error(spiega(error))
  const v = Object.fromEntries(data.map((p) => [p.chiave, p.valore as number]))
  return {
    ...(v as LimitiSlot),
    bonus: CHIAVI_BONUS.map((c) => v[c]!),
    malus_percento: v.dirigenza_malus_percento!,
  }
}

export type DatiEstiva = {
  stagione: Calendario
  regole: Regole
  candidati: Candidato[]
  /** Vuota se non è ancora cominciata. */
  dichiarazione: Dichiarazione | null
}
/** La dichiarazione estiva di una squadra per la stagione aperta; null se il termine non è fissato o è passato. */
export async function leggiEstiva(squadra: number): Promise<DatiEstiva | null> {
  const stagione = dichiarazioniAperte(await leggiCalendario())
  if (!stagione) return null
  const [regole, candidati, dichiarazione] = await Promise.all([
    leggiRegole(stagione.anno),
    leggiCandidati(squadra, stagione.anno),
    supabase
      .from('dichiarazioni')
      .select(COLONNE)
      .eq('tipo', 'estiva')
      .eq('squadra', squadra)
      .eq('stagione', stagione.anno)
      .neq('stato', 'annullata')
      .maybeSingle()
      .overrideTypes<Letta, { merge: false }>(),
  ])
  if (dichiarazione.error) throw new Error(spiega(dichiarazione.error))
  return {
    stagione,
    regole,
    candidati,
    dichiarazione: dichiarazione.data && pulisci(dichiarazione.data),
  }
}

/** Le richieste inviate, dalla più vecchia, per la coda del Triumvirato. */
export async function leggiInviate() {
  const { data, error } = await supabase
    .from('dichiarazioni')
    .select(COLONNE)
    .eq('stato', 'inviata')
    .order('inviata_il')
    .overrideTypes<Letta[], { merge: false }>()
  if (error) throw new Error(spiega(error))
  return data.map(pulisci)
}

/** Le richieste di un tipo che si possono vedere, dalla più recente. Le bozze e quelle ritirate no. */
export async function leggiRichieste(tipo: TipoRichiesta) {
  const { data, error } = await supabase
    .from('dichiarazioni')
    .select(COLONNE)
    .eq('tipo', tipo)
    .in('stato', ['inviata', 'approvata', 'respinta'])
    .order('id', { ascending: false })
    .overrideTypes<Letta[], { merge: false }>()
  if (error) throw new Error(spiega(error))
  return data.map(pulisci)
}

/** Le dichiarazioni estive approvate più recenti: sono pubbliche. */
export async function leggiApprovate() {
  const { data, error } = await supabase
    .from('dichiarazioni')
    .select(COLONNE)
    .eq('tipo', 'estiva')
    .eq('stato', 'approvata')
    .order('stagione', { ascending: false })
    .order('squadra')
    .overrideTypes<Letta[], { merge: false }>()
  if (error) throw new Error(spiega(error))
  return data.filter((d) => d.stagione === data[0]!.stagione).map(pulisci)
}

export type DatiRichiesta = {
  richiesta: Dichiarazione
  squadra: string
  /** Vuota se la stagione è già chiusa. */
  stagione: Calendario | undefined
  regole: Regole
  /** Nomi degli U21 dichiarati senza data di nascita: l'età la verifica il Triumvirato. */
  daVerificare: string[]
}
/** Una richiesta con quello che serve per leggerla e deciderla; null se non c'è o non si può vedere. */
export async function leggiRichiesta(id: number): Promise<DatiRichiesta | null> {
  const { data, error } = await supabase
    .from('dichiarazioni')
    .select(COLONNE)
    .eq('id', id)
    .maybeSingle()
    .overrideTypes<Letta, { merge: false }>()
  if (error) throw new Error(spiega(error))
  if (!data) return null
  const richiesta = pulisci(data)
  const u21 = richiesta.giocatori.filter((g) => g.come === 'u21').map((g) => g.giocatore)
  const [squadra, calendario, regole, senzaData] = await Promise.all([
    supabase.from('squadre').select('nome').eq('id', richiesta.squadra).single(),
    leggiCalendario(),
    leggiRegole(richiesta.stagione),
    supabase.from('giocatori').select('nome').in('id', u21).is('nato_il', null).order('nome'),
  ])
  const errore = squadra.error ?? senzaData.error
  if (errore) throw new Error(spiega(errore))
  return {
    richiesta,
    squadra: squadra.data!.nome as string,
    stagione: calendario.find((s) => s.anno === richiesta.stagione),
    regole,
    daVerificare: senzaData.data!.map((g) => g.nome as string),
  }
}

const NOMI: Record<TipoRichiesta, string> = {
  estiva: 'Dichiarazione estiva',
  svincolo: 'Svincolo',
  contratto: 'Contratto nuovo',
  clausole: 'Clausole rescissorie',
}
export const titoloRichiesta = (d: Dichiarazione) =>
  d.tipo === 'svincolo' || d.tipo === 'contratto'
    ? `${NOMI[d.tipo]}: ${d.giocatori.find((g) => g.come !== 'sostituto')?.nome}`
    : NOMI[d.tipo]

export const approvaRichiesta = (id: number) =>
  chiama('dichiarazione_approva', { p_dichiarazione: id })
export const respingiRichiesta = (id: number, motivo: string) =>
  chiama('dichiarazione_respingi', { p_dichiarazione: id, p_motivo: motivo })
export const riapriRichiesta = (id: number, motivo: string) =>
  chiama('dichiarazione_riapri', { p_dichiarazione: id, p_motivo: motivo })

export const leggiCandidati = (squadra: number, stagione: number) =>
  chiama<Candidato[]>('dichiarazione_candidati', { p_squadra: squadra, p_stagione: stagione })

/** Le scelte di una bozza: per ogni giocatore, perché resta. */
export type Scelte = { obiettivo: number | null; come: Record<number, Come> }

/** Solo le scelte che si possono ancora fare: nel frattempo la rosa può essere cambiata. */
export function scelteValide(d: Dichiarazione, candidati: Candidato[]): Scelte {
  const come: Scelte['come'] = {}
  for (const g of d.giocatori) {
    const c = candidati.find((x) => x.giocatore === g.giocatore)
    const x = c && ammessi(c).find((y) => y === g.come)
    if (x) come[g.giocatore] = x
  }
  return { obiettivo: d.obiettivo, come }
}
/** Gli U21 e chi è arrivato in estate restano senza costi: non serve confermarli. */
export const ammessi = (c: Candidato): Come[] =>
  c.contratto_anni
    ? []
    : c.u21
      ? ['u21']
      : [
          ...(c.estivo ? (['estivo'] as const) : []),
          ...(c.conferma_no ? [] : (['conferma'] as const)),
          ...(c.u21 === null ? (['u21'] as const) : []),
        ]

export function contaScelte(
  regole: LimitiSlot,
  candidati: Candidato[],
  come: Scelte['come'],
  coppa: boolean,
) {
  const quanti = (x: Come) => Object.values(come).filter((y) => y === x).length
  return contaSlot(regole, {
    triennali: candidati.filter((c) => (c.contratto_anni ?? 0) >= 3).length,
    biennali: candidati.filter((c) => c.contratto_anni === 2 || c.contratto_anni === 1).length,
    conferme: quanti('conferma'),
    estivi: quanti('estivo'),
    u21: quanti('u21'),
    coppa,
  })
}

export const creaDichiarazione = () => chiama<number>('dichiarazione_crea')
export const salvaDichiarazione = (id: number, s: Scelte) =>
  chiama('dichiarazione_salva', {
    p_dichiarazione: id,
    p_obiettivo: s.obiettivo,
    p_giocatori: Object.entries(s.come).map(([giocatore, come]) => ({
      giocatore: Number(giocatore),
      come,
    })),
  })
export const inviaDichiarazione = (id: number) =>
  chiama('dichiarazione_invia', { p_dichiarazione: id })
export const ritiraDichiarazione = (id: number) =>
  chiama('dichiarazione_ritira', { p_dichiarazione: id })
