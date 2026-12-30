import { useCallback } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { diGestione } from '../avvisi'
import { Avviso } from '../componenti/Avviso'
import { ElencoAvvisi } from '../componenti/ElencoAvvisi'
import { StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Numeri } from '../componenti/Numeri'
import { Pagina } from '../componenti/Pagina'
import { useDati } from '../dati'
import { dataEstesa, numero } from '../formato'
import { leggiHome, type DatiHome } from '../home'
import { TIPI_SCADENZA } from '../scadenze'
import { riassunto } from '../trattative'

export function Home() {
  const utente = useUtente()
  const squadra = utente.squadra?.id
  const leggi = useCallback(() => leggiHome(squadra), [squadra])
  const { dati, errore, carica } = useDati(leggi)
  return (
    <Pagina titolo={utente.squadra?.nome ?? `Ciao, ${utente.nome}`} nome="Home">
      {dati ? <Contenuto dati={dati} /> : <StatoLettura errore={errore} carica={carica} />}
    </Pagina>
  )
}

function Contenuto({ dati }: { dati: DatiHome }) {
  const { mia, limiti } = dati
  const fare = dati.avvisi.filter((a) => a.genere === 'fare' && !diGestione(a))
  const gestione = dati.avvisi.filter(diGestione)
  const informazioni = dati.avvisi.length - fare.length - gestione.length
  const contratti = mia
    ? [...mia.rosa, ...mia.ceduti].filter((g) => g.proprietaria === mia.id && g.contratto_al)
    : []
  return (
    <>
      {mia && mia.fuoriLimite.length > 0 && (
        <Avviso tono="errore" titolo="La tua rosa è fuori limite" regola="7 e 17">
          {mia.fuoriLimite.join('. ')}.
        </Avviso>
      )}
      {mia && (
        <Numeri
          voci={[
            ['Valore rosa', numero(mia.valore), `/bilanci/${mia.id}`],
            ['Giocatori', `${mia.rosa.length}/${limiti.rosa_max}`, `/rose/${mia.id}`],
            ['Contratti', `${contratti.length}/${limiti.slot_ordinari}`, '/altro/contratti'],
          ]}
        />
      )}
      <Avviso tono="info" titolo={dati.fase}>
        {dati.prossima
          ? `Prossima data: ${dataEstesa(dati.prossima.data)}, ${dati.prossima.testo}.`
          : 'Non ci sono altre date fissate.'}
      </Avviso>
      <div className="colonne">
        <div>
          <section>
            <h2>Da fare</h2>
            {fare.length > 0 ? (
              <ElencoAvvisi avvisi={fare} />
            ) : (
              <div className="scheda">Non hai niente da fare.</div>
            )}
            <ul className="righe conferma">
              {gestione.length > 0 && (
                <Voce
                  a="/altro/gestione"
                  titolo="Gestione della Lega"
                  nota={gestione.map((a) => a.titolo).join('. ')}
                />
              )}
              <Voce
                a="/avvisi"
                titolo="Tutti gli avvisi"
                nota={
                  informazioni === 0
                    ? 'Nessuna novità'
                    : informazioni === 1
                      ? '1 informazione per te'
                      : `${informazioni} informazioni per te`
                }
              />
            </ul>
          </section>
        </div>
        <div>
          <section>
            <h2>Prossime scadenze</h2>
            <ul className="righe">
              {dati.scadenze.map((s) => (
                <Voce
                  key={[s.tipo, s.a, s.data, s.titolo].join()}
                  a={s.a}
                  titolo={s.titolo}
                  nota={`${TIPI_SCADENZA[s.tipo]}, ${dataEstesa(s.data)}`}
                />
              ))}
              {dati.scadenze.length === 0 && <li className="riga">Nessuna scadenza in arrivo.</li>}
              <Voce a="/altro/scadenzario" titolo="Vedi tutte" />
            </ul>
          </section>
          {dati.ultime.length > 0 && (
            <section>
              <h2>Ultime trattative della Lega</h2>
              <ul className="righe">
                {dati.ultime.map((t) => (
                  <Voce
                    key={t.id}
                    a={`/mercato/${t.id}`}
                    titolo={riassunto(t)}
                    nota={`${dati.squadre.get(t.proponente)}, ${dati.squadre.get(t.altra)}`}
                  />
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  )
}

function Voce({ a, titolo, nota }: { a: string; titolo: string; nota?: string }) {
  return (
    <li>
      <Link className="riga" to={a}>
        <span className="riga-testo">
          <strong>{titolo}</strong>
          {nota && <small className="testo-breve">{nota}</small>}
        </span>
        <Icona nome="avanti" lato={18} />
      </Link>
    </li>
  )
}
