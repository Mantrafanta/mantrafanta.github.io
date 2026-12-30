import type { TipoDiritto } from './condizioni'
import { chiama, spiega } from './dati'
import { oggi } from './prestiti'
import type { InRosa } from './rose'
import { supabase } from './supabase'

/** Una riga della vista "diritti": a che punto è oggi un riscatto, una recompra o una proroga. */
export type Diritto = {
  id: number
  trattativa: number
  giocatore: number
  tipo: TipoDiritto
  titolare: number
  cedente: number
  ricevente: number
  entro: string | null
  /** La trattativa di altri a cui il titolare di una recompra deve rispondere, e fino a quando. */
  terzo: number | null
  terzo_entro: string | null
  esercitata_il: string | null
  /** Falso se il passaggio aspetta la data dell'asta principale. */
  registrato: boolean
  stato: 'futuro' | 'aperto' | 'esercitato' | 'scaduto' | 'decaduto' | 'sospeso'
}
export const COLONNE_DIRITTI =
  'id, trattativa, giocatore, tipo, titolare, cedente, ricevente, entro, terzo, terzo_entro, esercitata_il, registrato, stato'

export const esercita = (id: number) => chiama('diritto_esercita', { p_diritto: id })
export const rinuncia = (id: number, trattativa: number) =>
  chiama('recompra_rinuncia', { p_diritto: id, p_trattativa: trattativa })

/** Un obbligo arrivato a scadenza lo può registrare anche chi cede il giocatore. */
export const puoEsercitare = (d: Diritto, squadra: number | undefined, giorno = oggi()) =>
  d.stato === 'aperto' &&
  (squadra === d.titolare ||
    (d.tipo === 'obbligo' && squadra === d.cedente && d.entro !== null && d.entro <= giorno))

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
