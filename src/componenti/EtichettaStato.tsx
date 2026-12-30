import type { StatoDichiarazione } from '../dichiarazioni'
import { statoMostrato, type StatoTrattativa, type Trattativa } from '../trattative'

const TONI: Record<StatoTrattativa | StatoDichiarazione | 'effettiva', string> = {
  bozza: '',
  proposta: 'tono-avviso',
  inviata: 'tono-avviso',
  approvata: 'tono-info',
  effettiva: 'tono-ok',
  respinta: 'tono-errore',
  annullata: '',
}

export function EtichettaStato({ t }: { t: Pick<Trattativa, 'stato' | 'effetto_il'> }) {
  const stato = statoMostrato(t)
  return <span className={`etichetta ${TONI[stato]}`}>{stato}</span>
}

/** Una dichiarazione approvata è definitiva: non ha un giorno di effetto da aspettare. */
export function EtichettaDichiarazione({ stato }: { stato: StatoDichiarazione }) {
  return (
    <span className={`etichetta ${stato === 'approvata' ? 'tono-ok' : TONI[stato]}`}>{stato}</span>
  )
}
