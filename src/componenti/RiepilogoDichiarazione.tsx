import type { Come, Dichiarazione, Regole } from '../dichiarazioni'
import { conSegno, numero } from '../formato'

const TITOLI: Record<Come, string> = {
  contratto: 'Sotto contratto',
  conferma: 'Conferme',
  estivo: 'Acquisti estivi',
  u21: 'U21',
}

/** Chi resta e quanti crediti si spostano. Il saldo sta su Leghe: l'app ricorda solo questi. */
export function RiepilogoDichiarazione(p: {
  giocatori: Pick<Dichiarazione['giocatori'][number], 'giocatore' | 'nome' | 'come' | 'importo'>[]
  obiettivo: number | null
  regole: Regole
}) {
  const costo = p.giocatori.reduce((n, g) => n + (g.importo ?? 0), 0)
  const bonus = p.obiettivo ? p.regole.bonus[p.obiettivo - 1]! : 0
  return (
    <>
      <ul className="righe">
        {(Object.keys(TITOLI) as Come[]).map((come) => {
          const chi = p.giocatori.filter((g) => g.come === come)
          return (
            <li key={come} className="riga">
              <span className="riga-testo">
                <strong>{TITOLI[come]}</strong>
                <small>{chi.map((g) => g.nome).join(', ') || 'Nessuno'}</small>
              </span>
              <strong>{chi.length}</strong>
            </li>
          )
        })}
      </ul>
      <section>
        <h2>Crediti</h2>
        <ul className="righe">
          <li className="riga">
            <span className="riga-testo">Costo delle conferme</span>
            <strong>{costo > 0 ? `${conSegno(-costo)} cr` : '0 cr'}</strong>
          </li>
          <li className="riga">
            <span className="riga-testo">
              Obiettivo dirigenza
              <small>
                {p.obiettivo
                  ? `${p.obiettivo}° posto. Se non lo raggiungi restituisci ${numero(malus(p.regole, p.obiettivo))} cr`
                  : 'Nessun bonus richiesto'}
              </small>
            </span>
            <strong>{bonus > 0 ? `${conSegno(bonus)} cr` : '0 cr'}</strong>
          </li>
        </ul>
        <p className="nota">Il saldo resta quello di Leghe: controlla lì di avere i crediti.</p>
      </section>
    </>
  )
}

export const malus = (r: Regole, obiettivo: number) =>
  Math.ceil((r.bonus[obiettivo - 1]! * r.malus_percento) / 100)
