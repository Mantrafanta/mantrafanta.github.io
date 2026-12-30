import { anno } from '../formato'
import type { TipoMossa } from '../prevista'
import type { InRosa } from '../rose'

const COLORI: Record<string, string> = {
  POR: 'porta',
  B: 'difesa',
  DD: 'difesa',
  DS: 'difesa',
  DC: 'difesa',
  E: 'centro',
  M: 'centro',
  C: 'centro',
  T: 'trequarti',
  W: 'trequarti',
  A: 'attacco',
  PC: 'attacco',
}

export const nomeRuolo = (r: string) => r[0] + r.slice(1).toLowerCase()

export function Ruoli({ ruoli }: { ruoli: string[] }) {
  return (
    <span className="ruoli">
      {ruoli.map((r) => (
        <span key={r} className={`ruolo ruolo-${COLORI[r]}`}>
          {nomeRuolo(r)}
        </span>
      ))}
    </span>
  )
}

/** Contratto, prestito e U21, visti dalla squadra che lo ha in rosa. */
export function Etichette({ g, mossa }: { g: InRosa; mossa?: TipoMossa }) {
  return (
    <span className="etichette">
      {mossa && (
        <span className={`etichetta ${mossa === 'In partenza' ? 'tono-errore' : 'tono-info'}`}>
          {mossa}
        </span>
      )}
      {g.contratto_al && (
        <span className="etichetta tono-ok">Contratto {anno(g.contratto_al)}</span>
      )}
      {g.prestito_al && <span className="etichetta tono-avviso">Prestito</span>}
      {g.u21 && <span className="etichetta tono-info">U21</span>}
      {!g.serie_a && <span className="etichetta">Fuori listone</span>}
    </span>
  )
}
