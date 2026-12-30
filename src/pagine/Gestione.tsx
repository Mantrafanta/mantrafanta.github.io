import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { diGestione, leggiAvvisi } from '../avvisi'
import { ElencoAvvisi } from '../componenti/ElencoAvvisi'
import { StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Riga, Sezione } from '../componenti/Righe'
import { useDati } from '../dati'
import { leggiRose } from '../rose'
import { SoloGestione } from './SoloAdmin'

export function Gestione() {
  return (
    <SoloGestione titolo="Gestione" torna={{ a: '/altro', nome: 'Altro' }}>
      <Pannello />
    </SoloGestione>
  )
}

const leggi = async () => {
  const [avvisi, rose] = await Promise.all([leggiAvvisi(), leggiRose()])
  return {
    avvisi: avvisi.filter(diGestione),
    fuori: rose.squadre.filter((s) => s.fuoriLimite.length > 0),
  }
}

function Pannello() {
  const { admin, triumvirato } = useUtente()
  const { dati, errore, carica } = useDati(leggi)
  return (
    <div className="colonne">
      <div>
        {!dati ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : (
          <>
            <section>
              <h2>Da fare</h2>
              {dati.avvisi.length > 0 ? (
                <ElencoAvvisi avvisi={dati.avvisi} />
              ) : (
                <div className="scheda">Niente da gestire per ora.</div>
              )}
            </section>
            <section>
              <h2>Squadre fuori limite</h2>
              <ul className="righe">
                {dati.fuori.map((s) => (
                  <li key={s.id}>
                    <Link className="riga" to={`/rose/${s.id}`}>
                      <span className="riga-testo">
                        <strong>{s.nome}</strong>
                        <small>{s.fuoriLimite.join('. ')}</small>
                      </span>
                      <Icona nome="avanti" lato={18} />
                    </Link>
                  </li>
                ))}
                {dati.fuori.length === 0 && (
                  <li className="riga">Tutte le rose sono nei limiti.</li>
                )}
              </ul>
            </section>
          </>
        )}
      </div>
      <div>
        <Sezione titolo="Stagione">
          <Riga
            icona="orologio"
            titolo="Stagione"
            nota="Che cosa fare in ogni fase e i file da caricare"
            a="/altro/stagione"
          />
        </Sezione>
        {triumvirato && (
          <Sezione titolo="Triumvirato">
            <Riga
              icona="fatto"
              titolo="Approvazioni"
              nota="Trattative e richieste che aspettano il Triumvirato"
              a="/altro/approvazioni"
            />
            <Riga
              icona="scambio"
              titolo="Sessioni di mercato"
              nota="Apertura e chiusura, asta e dichiarazioni"
              a="/altro/sessioni"
            />
            <Riga
              icona="grafico"
              titolo="NBA"
              nota="A giugno riporta la Lega a 7.000"
              a="/altro/nba"
            />
            <Riga
              icona="home"
              titolo="FPF e fattore casa"
              nota="Dopo l’asta decide il fattore casa della nuova stagione"
              a="/altro/fpf"
            />
          </Sezione>
        )}
        {admin && (
          <Sezione titolo="Admin">
            <Riga
              icona="esterno"
              titolo="Dati da Leghe"
              nota="Gol, classifica finale, gettoni e crediti residui"
              a="/altro/dati-leghe"
            />
            <Riga
              icona="piu"
              titolo="Bonus e rettifiche"
              nota="Coppe, ULMI, multe e correzioni in crediti"
              a="/altro/bonus"
            />
            <Riga
              icona="persone"
              titolo="Utenti e ruoli"
              nota="Inviti, ruoli e sospensioni"
              a="/altro/utenti"
            />
            <Riga
              icona="regola"
              titolo="Parametri"
              nota="Importi, limiti e nomi delle squadre"
              a="/altro/parametri"
            />
            <Riga
              icona="file"
              titolo="Importazione file"
              nota="Lista calciatori, rose e classifica"
              a="/altro/importazione"
            />
          </Sezione>
        )}
      </div>
    </div>
  )
}
