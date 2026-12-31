import { useState } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { RoseAggiornate } from '../componenti/RoseAggiornate'
import { Stemma } from '../componenti/Stemma'
import { Tabella, type Colonna } from '../componenti/Tabella'
import { corrisponde, normalizza } from '../cerca'
import { Ruoli } from '../componenti/Giocatore'
import { useDati } from '../dati'
import { numero } from '../formato'
import { leggiRose, type Squadra } from '../rose'
import { useSchermoLargo } from '../schermo'

const COLONNE: Colonna<Squadra>[] = [
  {
    nome: 'Squadra',
    valore: (s) => s.nome,
    mostra: (s) => (
      <Link className="con-stemma" to={`/rose/${s.id}`}>
        <Stemma id={s.id} nome={s.nome} lato={30} />
        {s.nome}
      </Link>
    ),
  },
  { nome: 'Presidente', valore: (s) => s.presidente },
  { nome: 'Giocatori', valore: (s) => s.rosa.length },
  { nome: 'Portieri', valore: (s) => s.portieri },
  { nome: 'Valore rosa', valore: (s) => s.valore, mostra: (s) => numero(s.valore) },
  {
    nome: 'Limiti',
    valore: (s) => s.fuoriLimite.join('. ') || 'a posto',
    mostra: (s) =>
      s.fuoriLimite.length > 0 ? (
        <span className="etichetta tono-errore">{s.fuoriLimite.join('. ')}</span>
      ) : (
        'a posto'
      ),
  },
]

export function Rose() {
  const { dati, errore, carica } = useDati(leggiRose)
  const { squadra, admin } = useUtente()
  const mia = squadra?.id
  const largo = useSchermoLargo()
  const [cercato, setCercato] = useState('')
  if (!dati) {
    return (
      <Pagina titolo="Rose">
        <StatoLettura errore={errore} carica={carica} />
      </Pagina>
    )
  }
  // La propria squadra è sempre la prima.
  const squadre = dati.squadre.toSorted((a, b) => Number(b.id === mia) - Number(a.id === mia))
  const fuori = squadre.filter((s) => s.fuoriLimite.length > 0)
  const elenco = (
    <>
      {' '}
      {fuori.map((s) => (
        <Avviso key={s.id} titolo={`${s.nome} è fuori limite`}>
          {s.fuoriLimite.join('. ')}
        </Avviso>
      ))}
      {largo ? (
        <Tabella titolo="Squadre" colonne={COLONNE} righe={squadre} chiave={(s) => s.id} />
      ) : (
        <ul className="righe">
          {squadre.map((s) => (
            <li key={s.id}>
              <Link className="riga" to={`/rose/${s.id}`}>
                <Stemma id={s.id} nome={s.nome} lato={40} />
                <span className="riga-testo">
                  <strong>{s.nome}</strong>
                  <small>
                    {[s.id === mia ? 'Tu' : s.presidente, `${s.rosa.length} giocatori`]
                      .filter(Boolean)
                      .join(', ')}
                  </small>
                </span>
                <span className="riga-numero">
                  <strong>{numero(s.valore)}</strong>
                  <small>valore rosa</small>
                </span>
                <Icona nome="avanti" lato={18} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
  return (
    <Pagina titolo="Rose">
      <p className="sottotitolo">{squadre.length} squadre</p>
      <RoseAggiornate il={dati.aggiornate} />
      {admin && (
        <p className="nota-pagina">
          <Link to="/altro/importazione">Aggiorna le rose con un file</Link>
        </p>
      )}
      <input
        className="cerca"
        type="search"
        aria-label="Cerca un giocatore o una squadra"
        placeholder="Cerca un giocatore o una squadra"
        autoComplete="off"
        value={cercato}
        onChange={(e) => setCercato(e.target.value)}
      />
      {normalizza(cercato) ? <Trovati squadre={squadre} cercato={cercato} /> : elenco}
    </Pagina>
  )
}

/** Un giocatore si trova in qualunque rosa sia, con la squadra che lo ha oggi. */
function Trovati({ squadre, cercato }: { squadre: Squadra[]; cercato: string }) {
  const nomi = squadre.filter((s) => corrisponde(s.nome, cercato))
  const giocatori = squadre
    .flatMap((s) => s.rosa.map((g) => ({ g, squadra: s.nome })))
    .filter(({ g }) => corrisponde(g.nome, cercato))
    .toSorted((a, b) => a.g.nome.localeCompare(b.g.nome, 'it'))
  const quanti = nomi.length + giocatori.length
  return (
    <>
      <p className="nota-pagina" role="status">
        {quanti === 0
          ? 'Nessun risultato nelle rose della Lega.'
          : quanti === 1
            ? '1 risultato'
            : `${quanti} risultati`}
      </p>
      {quanti > 0 && (
        <ul className="righe">
          {nomi.map((s) => (
            <li key={`s${s.id}`}>
              <Link className="riga" to={`/rose/${s.id}`}>
                <Stemma id={s.id} nome={s.nome} lato={40} />
                <span className="riga-testo">
                  <strong>{s.nome}</strong>
                  <small>Squadra</small>
                </span>
                <Icona nome="avanti" lato={18} />
              </Link>
            </li>
          ))}
          {giocatori.map(({ g, squadra }) => (
            <li key={g.giocatore}>
              <Link className="riga" to={`/rose/giocatore/${g.giocatore}`}>
                <Ruoli ruoli={g.ruoli} />
                <span className="riga-testo">
                  <strong>{g.nome}</strong>
                  <small>{squadra}</small>
                </span>
                <Icona nome="avanti" lato={18} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
