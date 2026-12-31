import type { ReactNode } from 'react'
import { dataEstesa } from '../formato'
import type { Scambio } from '../trattative'
import { Campo } from './Campo'

type Condizioni = Pick<Scambio, 'condizioni' | 'controllo_il'>

export function MostraCondizioni({
  condizioni,
  controllo_il,
  condizioni_chiuse,
  children,
}: Condizioni & { condizioni_chiuse?: boolean; children?: ReactNode }) {
  if (!condizioni) return null
  return (
    <section>
      <h2>Condizioni e pagamenti futuri</h2>
      <div className="scheda">
        <p className="testo-libero">{condizioni}</p>
        {condizioni_chiuse ? (
          <small>Risolte, non c’è altro da controllare</small>
        ) : (
          controllo_il && <small>Da controllare il {dataEstesa(controllo_il)}</small>
        )}
      </div>
      {children && <div className="risoluzione">{children}</div>}
    </section>
  )
}

/** Testo libero e il giorno in cui guardare se si sono verificate. */
export function ScriviCondizioni(p: {
  valore: Condizioni
  /** Il giorno di effetto: non si controlla prima. */
  dal: string
  cambia: (valore: Condizioni) => void
}) {
  const { condizioni, controllo_il } = p.valore
  return (
    <section>
      <h2>Condizioni e pagamenti futuri</h2>
      <Campo
        etichetta="Che cosa avete deciso"
        nota="Pagamenti, riscatti, recompra, bonus: con importi e scadenze. Lascia vuoto se non c’è niente."
      >
        {(comuni) => (
          <textarea
            {...comuni}
            rows={6}
            placeholder="Per esempio: 6 crediti a gennaio, più 3 crediti se fa 30 presenze."
            value={condizioni ?? ''}
            onChange={(e) => p.cambia({ controllo_il, condizioni: e.target.value || null })}
          />
        )}
      </Campo>
      <Campo
        etichetta="Quando controllarle"
        nota="Quel giorno si guarda se le condizioni si sono verificate."
        type="date"
        required={!!condizioni?.trim()}
        min={p.dal}
        value={controllo_il ?? ''}
        onChange={(e) => p.cambia({ condizioni, controllo_il: e.target.value || null })}
      />
    </section>
  )
}
