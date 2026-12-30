import type { Dichiarazione } from '../dichiarazioni'
import { conSegno } from '../formato'
import { CASI } from '../svincoli'

/** Chi esce, chi entra al suo posto e quanti crediti si spostano. */
export function RiepilogoSvincolo({ d }: { d: Dichiarazione }) {
  const esce = d.giocatori.find((g) => g.come === 'svincolo')
  const entra = d.giocatori.find((g) => g.come === 'sostituto')
  return (
    <>
      <ul className="righe">
        <li className="riga">
          <span className="riga-testo">
            <strong>Esce {esce?.nome}</strong>
            <small>{CASI[d.caso!]}</small>
          </span>
          <strong>{conSegno(esce?.importo ?? 0)} cr</strong>
        </li>
        {entra && (
          <li className="riga">
            <span className="riga-testo">
              <strong>Entra {entra.nome}</strong>
              <small>Sostituto</small>
            </span>
            <strong>{conSegno(-entra.importo!)} cr</strong>
          </li>
        )}
      </ul>
      <p className="nota">Va fatto anche su Leghe, dove si aggiorna il saldo.</p>
    </>
  )
}
