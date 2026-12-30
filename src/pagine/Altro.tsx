import { useState } from 'react'
import { useUtente } from '../accesso/sessione'
import { diGestione, leggiAvvisi } from '../avvisi'
import { dichiarazioniAperte, leggiCalendario } from '../calendario'
import { clausoleAperte } from '../clausole'
import { CambioPassword } from '../componenti/CambioPassword'
import { Pagina } from '../componenti/Pagina'
import { Riga, Sezione } from '../componenti/Righe'
import { useDati } from '../dati'
import { giaInstallata, useInstallazione } from '../installazione'
import { supabase } from '../supabase'
import { leggiTema, scegliTema, TEMI, type Tema } from '../tema'

export function Altro() {
  const { admin, triumvirato, squadra } = useUtente()
  const calendario = useDati(leggiCalendario).dati
  const avvisi = useDati(leggiAvvisi).dati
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
        {(squadra || admin) && (
          <Riga
            icona="maglia"
            titolo="Stemma"
            nota={
              admin
                ? 'Carica il tuo o quello di un’altra squadra'
                : 'Carica quello della tua squadra'
            }
            a="/altro/stemma"
          />
        )}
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
        <Riga
          icona="menu"
          titolo="Registro"
          nota="Chi ha fatto che cosa, e quando"
          a="/altro/registro"
        />
        <Riga
          icona="file"
          titolo="Regolamento"
          nota="Il testo e i valori applicati dall’app"
          a="/altro/regolamento"
        />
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
            icona="regola"
            titolo="Gestione della Lega"
            nota="Approvazioni, stagione, file e dati"
            a="/altro/gestione"
            quante={avvisi?.filter(diGestione).length}
          />
        </Sezione>
      )}
      {!giaInstallata() && <Installazione />}
      <Aspetto />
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

function Aspetto() {
  const [tema, setTema] = useState(leggiTema)
  return (
    <section>
      <h2>Aspetto</h2>
      <div className="scelte" role="group" aria-label="Aspetto">
        {(Object.keys(TEMI) as Tema[]).map((t) => (
          <button
            key={t}
            aria-pressed={t === tema}
            onClick={() => {
              scegliTema(t)
              setTema(t)
            }}
          >
            {TEMI[t]}
          </button>
        ))}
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
