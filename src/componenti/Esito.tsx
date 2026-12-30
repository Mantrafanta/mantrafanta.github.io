import type { ReactNode } from 'react'
import type { Esito } from '../dati'
import { Avviso } from './Avviso'

export function MostraEsito({ esito, children }: { esito: Esito; children?: ReactNode }) {
  return (
    <div role="status">
      {esito.errore && <Avviso tono="errore" titolo={esito.errore} />}
      {esito.fatto && <Avviso tono="ok" titolo={esito.fatto} />}
      {children}
    </div>
  )
}

/** Al posto della pagina, finché i dati non ci sono; sopra la pagina, se un aggiornamento non riesce. */
export function StatoLettura(p: { errore?: string; carica: () => Promise<unknown> }) {
  if (!p.errore)
    return (
      <div className="attesa">
        <p>Un momento…</p>
        <div className="sagoma" />
        <div className="sagoma alta" />
      </div>
    )
  return (
    <div role="alert">
      <Avviso tono="errore" titolo={p.errore}>
        <button className="pulsante secondario" onClick={() => void p.carica()}>
          Riprova
        </button>
      </Avviso>
    </div>
  )
}
