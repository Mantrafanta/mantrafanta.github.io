import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { dichiaraClausole, leggiClausole, type DatiClausole } from '../clausole'
import { Avviso } from '../componenti/Avviso'
import { EtichettaDichiarazione } from '../componenti/EtichettaStato'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Ruoli } from '../componenti/Giocatore'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { useAzione, useDati } from '../dati'
import { numero } from '../formato'

export function Clausole() {
  const { squadra } = useUtente()
  const leggi = useCallback(() => leggiClausole(squadra?.id), [squadra])
  const { dati, errore, carica } = useDati(leggi)
  return (
    <>
      <Link className="indietro" to="/altro">
        <Icona nome="indietro" lato={18} /> Altro
      </Link>
      <Pagina titolo="Clausole rescissorie">
        {!dati ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : (
          <div className="colonne">
            <section>
              <h2>Le mie clausole</h2>
              <Mie dati={dati} squadra={squadra?.id} carica={carica} />
            </section>
            <section>
              <h2>Tutta la Lega</h2>
              <Lega dati={dati} squadra={squadra?.id} />
            </section>
          </div>
        )}
      </Pagina>
    </>
  )
}

type Props = { dati: DatiClausole; squadra: number | undefined; carica: () => Promise<unknown> }

function Mie({ dati, squadra, carica }: Props) {
  if (!squadra) return <div className="scheda">Non sei presidente di nessuna squadra.</div>
  const s = dati.sospesa
  return (
    <>
      {s && (
        <ul className="righe">
          <li>
            <Link className="riga" to={`/altro/richieste/${s.id}`}>
              <span className="riga-testo">
                <strong>{s.giocatori.map((g) => g.nome).join(', ')}</strong>
                {s.motivo && <small>{s.motivo}</small>}
              </span>
              <EtichettaDichiarazione stato={s.stato} />
            </Link>
          </li>
        </ul>
      )}
      {!dati.aperta ? (
        <div className="scheda">
          Si scelgono dopo il mercato di gennaio, dal giorno deciso dal Triumvirato.
        </div>
      ) : s?.stato === 'inviata' ? (
        <p className="nota">Per cambiarla, aprila e ritirala.</p>
      ) : (
        <Scelta dati={dati} squadra={squadra} carica={carica} />
      )}
    </>
  )
}

function Scelta({ dati, squadra, carica }: Props) {
  const attuali = dati.lega.find((x) => x.squadra === squadra)?.clausole ?? []
  const [scelti, setScelti] = useState(() => attuali.map((c) => c.giocatore))
  const { attesa, esito, esegui } = useAzione(carica)
  const mancano = dati.quante - scelti.length
  const uguali =
    mancano === 0 &&
    attuali.length === scelti.length &&
    attuali.every((c) => scelti.includes(c.giocatore))
  return (
    <>
      <p className="nota">
        {dati.quante} giocatori. L’importo è il doppio del FVM di Lega di agosto. Decadono il 1°
        luglio.
      </p>
      <ul className="righe">
        {dati.sceglibili.map((g) => {
          const scelto = scelti.includes(g.giocatore)
          return (
            <li key={g.giocatore}>
              <label className="spunta">
                <input
                  type="checkbox"
                  checked={scelto}
                  disabled={g.importo === null || (!scelto && mancano <= 0)}
                  onChange={() =>
                    setScelti(
                      scelto ? scelti.filter((x) => x !== g.giocatore) : [...scelti, g.giocatore],
                    )
                  }
                />
                <Ruoli ruoli={g.ruoli} />
                <span className="riga-testo">
                  <strong>{g.nome}</strong>
                  <small>
                    {g.fvm === null ? 'Ad agosto non aveva un FVM' : `FVM ${numero(g.fvm)}`}
                  </small>
                </span>
                {g.importo !== null && <strong>{numero(g.importo)} cr</strong>}
              </label>
            </li>
          )
        })}
      </ul>
      <MostraEsito esito={esito} />
      <button
        className="pulsante largo conferma"
        disabled={attesa || mancano !== 0 || uguali}
        onClick={() =>
          void esegui(async () => {
            await dichiaraClausole(scelti)
            window.scrollTo(0, 0)
            return {}
          })
        }
      >
        {mancano > 0
          ? `Invia: ${mancano === 1 ? 'ne manca 1' : `ne mancano ${mancano}`}`
          : uguali
            ? 'Sono quelle già approvate'
            : 'Invia al Triumvirato'}
      </button>
    </>
  )
}

function Lega({ dati, squadra }: Omit<Props, 'carica'>) {
  const con = dati.lega.filter((s) => s.clausole.length > 0)
  if (con.length === 0) return <div className="scheda">Nessuna clausola approvata.</div>
  return (
    <>
      <ul className="righe">
        {con.map((s) => (
          <li key={s.squadra} className="riga">
            <span className="riga-testo">
              <strong>{s.nome}</strong>
              {s.clausole.map((c) => (
                <small key={c.giocatore}>
                  <Link to={`/rose/giocatore/${c.giocatore}`}>{c.nome}</Link>, {numero(c.importo)}{' '}
                  cr
                </small>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {squadra && dati.mercatoAperto ? (
        <Link className="pulsante secondario conferma" to="/mercato/nuova">
          Nuova trattativa
        </Link>
      ) : (
        <p className="nota">Per prenderne uno serve una trattativa, a mercato aperto.</p>
      )}
      {con.some((s) => s.clausole.length < dati.quante) && (
        <Avviso tono="info" titolo="Meno clausole">
          Chi cambia squadra non ha più la clausola.
        </Avviso>
      )}
    </>
  )
}
