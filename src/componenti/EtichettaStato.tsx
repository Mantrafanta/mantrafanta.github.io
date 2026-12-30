import { statoMostrato, type StatoTrattativa, type Trattativa } from '../trattative'

const TONI: Record<StatoTrattativa | 'effettiva', string> = {
  bozza: '',
  proposta: 'tono-avviso',
  approvata: 'tono-info',
  effettiva: 'tono-ok',
  respinta: 'tono-errore',
  annullata: '',
}

export function EtichettaStato({ t }: { t: Pick<Trattativa, 'stato' | 'effetto_il'> }) {
  const stato = statoMostrato(t)
  return <span className={`etichetta ${TONI[stato]}`}>{stato}</span>
}
