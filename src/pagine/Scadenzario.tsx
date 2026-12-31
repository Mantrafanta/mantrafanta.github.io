import { useState } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { StatoLettura } from '../componenti/Esito'
import { Filtro } from '../componenti/Filtro'
import { Giorno } from '../componenti/Giorno'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { useDati } from '../dati'
import { dataEstesa, mese } from '../formato'
import { oggi } from '../prestiti'
import { leggiScadenze, TIPI_SCADENZA, type DatiScadenze, type Scadenza } from '../scadenze'

export function Scadenzario() {
  const { dati, errore, carica } = useDati(leggiScadenze)
  return (
    <>
      <Link className="indietro" to="/altro">
        <Icona nome="indietro" lato={18} /> Altro
      </Link>
      <Pagina titolo="Scadenzario">
        {dati ? <Elenco dati={dati} /> : <StatoLettura errore={errore} carica={carica} />}
      </Pagina>
    </>
  )
}

/** I gruppi in cima: l'ultimo è il primo. */
const PRIMA = ['Da controllare', 'Da pagare']

function Elenco({ dati }: { dati: DatiScadenze }) {
  const { squadra: mia, triumvirato } = useUtente()
  const [squadra, setSquadra] = useState('')
  const [tipo, setTipo] = useState('')
  const trovate = dati.scadenze.filter(
    (s) => (!squadra || s.squadre.includes(Number(squadra))) && (!tipo || s.tipo === tipo),
  )
  const daControllare = (s: Scadenza) => s.tipo === 'condizioni' && s.data <= oggi()
  const gruppi = Map.groupBy(trovate, (s) =>
    s.tipo === 'pagamento' ? 'Da pagare' : daControllare(s) ? 'Da controllare' : mese(s.data),
  )
  const squadre = [...dati.squadre.keys()].toSorted(
    (a, b) => Number(b === mia?.id) - Number(a === mia?.id),
  )
  return (
    <>
      <div className="filtri">
        <Filtro
          nome="Squadra"
          valore={squadra}
          cambia={setSquadra}
          voci={squadre.map(String)}
          mostra={(id) =>
            Number(id) === mia?.id ? 'La mia squadra' : (dati.squadre.get(Number(id)) ?? '')
          }
        />
        <Filtro
          nome="Tipo"
          valore={tipo}
          cambia={setTipo}
          voci={Object.keys(TIPI_SCADENZA)}
          mostra={(t) => TIPI_SCADENZA[t as Scadenza['tipo']]}
        />
      </div>
      {/* Prima ciò che aspetta il Triumvirato, anche se un prestito finisce prima. */}
      {[...gruppi]
        .toSorted(([a], [b]) => PRIMA.indexOf(b) - PRIMA.indexOf(a))
        .map(([titolo, voci]) => (
          <section key={titolo}>
            <h2>{titolo}</h2>
            {triumvirato && titolo === 'Da controllare' && (
              <p className="nota">Apri una trattativa per risolverne le condizioni.</p>
            )}
            {triumvirato && titolo === 'Da pagare' && (
              <p className="nota">
                Quando i crediti passano su Leghe, segna la trattativa come pagata.
              </p>
            )}
            <ul className="righe">
              {voci.map((s) => (
                <li key={[s.tipo, s.a, s.data, s.titolo].join()}>
                  <Link className="riga" to={s.a}>
                    <Giorno data={s.data} />
                    <span className="riga-testo">
                      <strong>{s.titolo}</strong>
                      <small>
                        {s.tipo === 'pagamento' ? 'Risolta' : TIPI_SCADENZA[s.tipo]},{' '}
                        {dataEstesa(s.data)}
                      </small>
                      <small className="testo-breve">{s.testo}</small>
                    </span>
                    <Icona nome="avanti" lato={18} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      {trovate.length === 0 && (
        <div className="scheda">
          {dati.scadenze.length === 0
            ? 'Nessuna scadenza in arrivo.'
            : 'Nessuna scadenza con questi filtri.'}
        </div>
      )}
    </>
  )
}
