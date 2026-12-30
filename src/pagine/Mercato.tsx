import { StatoLettura } from '../componenti/Esito'
import { InArrivo, Pagina } from '../componenti/Pagina'
import { StatoMercato } from '../componenti/StatoMercato'
import { useDati } from '../dati'
import { leggiSessioni } from '../sessioni'

export function Mercato() {
  const { dati, errore, carica } = useDati(leggiSessioni)
  return (
    <Pagina titolo="Mercato">
      {dati ? <StatoMercato sessioni={dati} /> : <StatoLettura errore={errore} carica={carica} />}
      <InArrivo>Le trattative della Lega e le nuove proposte.</InArrivo>
    </Pagina>
  )
}
