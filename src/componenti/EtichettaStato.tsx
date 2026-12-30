import type { StatoTrattativa } from '../trattative'

const TONI: Record<StatoTrattativa, string> = {
  bozza: '',
  proposta: 'tono-avviso',
  approvata: 'tono-ok',
  respinta: 'tono-errore',
  annullata: '',
}

export const EtichettaStato = ({ stato }: { stato: StatoTrattativa }) => (
  <span className={`etichetta ${TONI[stato]}`}>{stato}</span>
)
