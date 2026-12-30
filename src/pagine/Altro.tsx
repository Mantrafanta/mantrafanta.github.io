import { useUtente } from '../accesso/sessione'
import { dichiarazioniAperte, leggiCalendario } from '../calendario'
import { clausoleAperte } from '../clausole'
import { CambioPassword } from '../componenti/CambioPassword'
import { Pagina } from '../componenti/Pagina'
import { Riga, Sezione } from '../componenti/Righe'
import { useDati } from '../dati'
import { giaInstallata, useInstallazione } from '../installazione'
import { supabase } from '../supabase'

export function Altro() {
  const { admin, triumvirato } = useUtente()
  const calendario = useDati(leggiCalendario).dati
  return (
    <Pagina titolo="Altro">
      <Sezione titolo="La mia squadra">
        <Riga
          icona="documento"
          titolo="Contratti e conferme"
          nota={
            calendario && dichiarazioniAperte(calendario)
              ? 'La dichiarazione estiva è aperta'
              : 'Slot usati e dichiarazione estiva'
          }
          a="/altro/contratti"
        />
        <Riga
          icona="scudo"
          titolo="Clausole rescissorie"
          nota={
            !calendario || clausoleAperte(calendario)
              ? 'Le mie e quelle di tutta la Lega'
              : 'Si scelgono dopo il mercato di gennaio'
          }
          a="/altro/clausole"
        />
      </Sezione>
      <Sezione titolo="La Lega">
        <Riga
          icona="orologio"
          titolo="Scadenzario"
          nota="Condizioni, prestiti e contratti in scadenza"
          a="/altro/scadenzario"
        />
        <Riga
          icona="euro"
          titolo="Cassa in euro"
          nota="Quote, versamenti e premi di ogni squadra"
          a="/altro/cassa"
        />
        <Riga icona="menu" titolo="Registro" />
        <Riga icona="file" titolo="Regolamento" />
        <Riga
          icona="esterno"
          titolo="Leghe Fantacalcio"
          nota="Partite, formazioni, classifica, coppe e gettoni"
          a="https://leghe.fantacalcio.it/mantrafanta"
        />
      </Sezione>
      {(admin || triumvirato) && (
        <Sezione titolo="Gestione">
          <Riga
            icona="orologio"
            titolo="Stagione"
            nota="Che cosa fare in ogni fase e i file da caricare"
            a="/altro/stagione"
          />
          {triumvirato && (
            <>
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
            </>
          )}
          {admin && (
            <>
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
            </>
          )}
        </Sezione>
      )}
      {!giaInstallata() && <Installazione />}
      <Account />
    </Pagina>
  )
}

function Installazione() {
  const { disponibile, installa } = useInstallazione()
  return (
    <section>
      <h2>Sul telefono</h2>
      <div className="scheda">
        <p>Aggiungi Mantrafanta alla schermata Home per aprirla come le altre app.</p>
        {disponibile ? (
          <button className="pulsante" onClick={installa}>
            Installa
          </button>
        ) : (
          <ul className="istruzioni">
            <li>
              <strong>iPhone:</strong> tocca Condividi, poi «Aggiungi alla schermata Home».
            </li>
            <li>
              <strong>Android:</strong> apri il menu del browser, poi «Aggiungi a schermata Home» o
              «Installa app».
            </li>
          </ul>
        )}
      </div>
    </section>
  )
}

function Account() {
  const utente = useUtente()
  const ruoli = [utente.triumvirato && 'Triumvirato', utente.admin && 'Admin'].filter(Boolean)
  return (
    <section>
      <h2>Account</h2>
      <div className="scheda">
        <p>
          <strong>{utente.nome}</strong>
          <br />
          {[utente.squadra?.nome, ...ruoli].filter(Boolean).join(' · ')}
        </p>
        <button
          className="pulsante secondario"
          onClick={() => void supabase.auth.signOut({ scope: 'local' })}
        >
          Esci da questo dispositivo
        </button>
        <CambioPassword />
      </div>
    </section>
  )
}
