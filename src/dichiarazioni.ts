import { dichiarazioniAperte, leggiCalendario, type Calendario } from './calendario'
import { chiama, spiega } from './dati'
import { CHIAVI_SLOT, contaSlot, type LimitiSlot } from './slot'
import { supabase } from './supabase'

export type StatoDichiarazione = 'bozza' | 'inviata' | 'approvata' | 'respinta' | 'annullata'
/** Perché un giocatore resta; i contratti in corso si aggiungono da soli all'invio. */
export type Come = 'contratto' | 'conferma' | 'estivo' | 'u21'
export type Dichiarazione = {
  id: number
  squadra: number
  stagione: number
  stato: StatoDichiarazione
  /** Piazzamento promesso alla dirigenza, da 1 a 5; vuoto se non chiede il bonus. */
  obiettivo: number | null
  inviata_il: string | null
  motivo: string | null
  giocatori: { giocatore: number; nome: string; come: Come; importo: number | null }[]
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
  'id, squadra, stagione, stato, obiettivo, inviata_il, motivo, giocatori:dichiarazioni_giocatori(giocatore, come, importo, dati:giocatori(nome))'
type Letta = Omit<Dichiarazione, 'giocatori'> & {
  giocatori: (Omit<Dichiarazione['giocatori'][number], 'nome'> & { dati: { nome: string } })[]
}
const pulisci = (d: Letta): Dichiarazione => ({
  ...d,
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

export const leggiCandidati = (squadra: number, stagione: number) =>
  chiama<Candidato[]>('dichiarazione_candidati', { p_squadra: squadra, p_stagione: stagione })

/** Le scelte di una bozza: per ogni giocatore, perché resta. */
export type Scelte = { obiettivo: number | null; come: Record<number, Come> }

/** Solo le scelte che si possono ancora fare: nel frattempo la rosa può essere cambiata. */
export function scelteValide(d: Dichiarazione, candidati: Candidato[]): Scelte {
  const come: Scelte['come'] = {}
  for (const g of d.giocatori) {
    const c = candidati.find((x) => x.giocatore === g.giocatore)
    if (c && ammessi(c).includes(g.come)) come[g.giocatore] = g.come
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
