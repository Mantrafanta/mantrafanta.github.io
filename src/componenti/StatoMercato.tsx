import { dataEstesa } from '../formato'
import { situazione, stato, type SessioneMercato } from '../sessioni'
import { Avviso } from './Avviso'

const TONI = { aperta: 'tono-ok', 'in programma': 'tono-info', chiusa: '' }

export function EtichettaSessione({ sessione }: { sessione: SessioneMercato }) {
  const adesso = stato(sessione)
  return <span className={`etichetta ${TONI[adesso]}`}>{adesso}</span>
}

export function StatoMercato({ sessioni }: { sessioni: SessioneMercato[] }) {
  const { aperta, prossima } = situazione(sessioni)
  if (aperta)
    return (
      <Avviso tono="ok" titolo="Mercato aperto">
        {aperta.nome},{' '}
        {aperta.al ? `fino al ${dataEstesa(aperta.al)} compreso` : 'senza una data di chiusura'}.
      </Avviso>
    )
  return (
    <Avviso titolo="Mercato chiuso">
      {prossima
        ? `Riapre il ${dataEstesa(prossima.dal)} con ${prossima.nome}.`
        : 'Non c’è una prossima sessione in programma.'}
    </Avviso>
  )
}
