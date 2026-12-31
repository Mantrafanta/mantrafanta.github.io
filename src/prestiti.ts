import { chiama, spiega } from './dati'
import type { InRosa } from './rose'
import { supabase } from './supabase'

export type Periodo = { dal: string; al: string }

const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' })
/** Oggi in Italia, come lo vede il database. */
export const oggi = () => iso.format(new Date())

/** Da oggi al prossimo 30 giugno, la scadenza standard del regolamento. */
export function periodoStandard(giorno = oggi()): Periodo {
  const anno = Number(giorno.slice(0, 4))
  return { dal: giorno, al: `${giorno.slice(5) < '06-30' ? anno : anno + 1}-06-30` }
}

export const piuGiorni = (giorno: string, giorni: number) =>
  new Date(Date.parse(giorno) + giorni * 86_400_000).toISOString().slice(0, 10)

/** Lo stesso giorno dopo qualche mese, o l'ultimo del mese se non c'è. */
export function dopoMesi(giorno: string, mesi: number) {
  const [a, m, g] = giorno.split('-').map(Number) as [number, number, number]
  const ultimo = new Date(Date.UTC(a, m + mesi, 0)).getUTCDate()
  return new Date(Date.UTC(a, m - 1 + mesi, Math.min(g, ultimo))).toISOString().slice(0, 10)
}

export type DatiInterruzione = {
  prestito: number
  /** Quanto è costato; vuoto se non si ricava dalla trattativa. */
  costo: number | null
  percento: number
  sostituti: Pick<InRosa, 'giocatore' | 'nome' | 'ruoli'>[]
}
type Accordo = {
  proponente: number
  crediti_proponente: number
  crediti_altra: number
  trattative_giocatori: { giocatore: number }[]
}
/** Ciò che serve per interrompere il prestito in corso di un giocatore. */
export async function leggiInterruzione(g: InRosa): Promise<DatiInterruzione> {
  const [prestito, rosa, stagione, parametri] = await Promise.all([
    supabase
      .from('prestiti')
      .select(
        'id, tesseramenti!inner(giocatore), trattative(proponente, crediti_proponente, crediti_altra, trattative_giocatori(giocatore))',
      )
      .eq('tesseramenti.giocatore', g.giocatore)
      .eq('al', g.prestito_al!)
      .single()
      .overrideTypes<{ id: number; trattative: Accordo | null }, { merge: false }>(),
    supabase
      .from('rose')
      .select('giocatore, nome, ruoli, squadra, proprietaria, prestito_al')
      .eq('squadra', g.proprietaria)
      .order('nome')
      .overrideTypes<InRosa[], { merge: false }>(),
    supabase.from('stagioni').select('anno').eq('stato', 'in_corso').single(),
    supabase
      .from('parametri')
      .select('stagione, valore')
      .eq('chiave', 'prestito_interrotto_percento'),
  ])
  const errore = prestito.error ?? rosa.error ?? stagione.error ?? parametri.error
  if (errore) throw new Error(spiega(errore))
  const t = prestito.data!.trattative
  // Con più giocatori non si sa quanto dei crediti era per il prestito.
  const netto = t && t.trattative_giocatori.length === 1 && t.crediti_proponente - t.crediti_altra
  return {
    prestito: prestito.data!.id,
    costo:
      netto === null || netto === false
        ? null
        : Math.max(0, t!.proponente === g.squadra ? netto : -netto),
    percento: parametri.data!.find((p) => p.stagione === stagione.data!.anno)!.valore as number,
    sostituti: rosa.data!.filter(
      (x) =>
        x.proprietaria === g.proprietaria &&
        !x.prestito_al &&
        x.giocatore !== g.giocatore &&
        x.ruoli.some((r) => g.ruoli.includes(r)),
    ),
  }
}
export const interrompi = (
  prestito: number,
  data: string,
  esito: { costo: number } | { sostituto: number },
) =>
  chiama('prestito_interrompi', {
    p_prestito: prestito,
    p_data: data,
    p_costo: 'costo' in esito ? esito.costo : null,
    p_sostituto: 'sostituto' in esito ? esito.sostituto : null,
  })

export const dopoGiorni = (giorno: string, giorni: number) =>
  new Date(Date.parse(giorno) + giorni * 86_400_000).toISOString().slice(0, 10)
