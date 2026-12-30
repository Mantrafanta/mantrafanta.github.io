import { useCallback, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { EtichettaDichiarazione } from '../componenti/EtichettaStato'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { RiepilogoDichiarazione } from '../componenti/RiepilogoDichiarazione'
import { RiepilogoSvincolo } from '../componenti/RiepilogoSvincolo'
import { scadenzaContratto } from '../contratti'
import { useAzione, useDati } from '../dati'
import {
  approvaRichiesta,
  leggiRichiesta,
  respingiRichiesta,
  riapriRichiesta,
  ritiraDichiarazione,
  titoloRichiesta,
  type DatiRichiesta,
} from '../dichiarazioni'
import { dataEstesa, dataOra, numero } from '../formato'
import { oggi } from '../prestiti'

/** Una richiesta di una squadra: la leggono chi l'ha inviata e il Triumvirato, tutti dopo l'approvazione. */
export function Richiesta() {
  const id = Number(useParams().richiesta)
  const leggi = useCallback(() => leggiRichiesta(id), [id])
  const { dati, errore, carica } = useDati(leggi)
  const { triumvirato } = useUtente()
  const [indietro, dove] =
    triumvirato && dati?.richiesta.stato === 'inviata'
      ? ['/altro/approvazioni', 'Approvazioni']
      : dati?.richiesta.tipo === 'svincolo'
        ? ['/altro/svincoli', 'Svincoli']
        : dati?.richiesta.tipo === 'clausole'
          ? ['/altro/clausole', 'Clausole rescissorie']
          : ['/altro/contratti', 'Contratti e conferme']
  return (
    <>
      <Link className="indietro" to={indietro}>
        <Icona nome="indietro" lato={18} /> {dove}
      </Link>
      <Pagina titolo={dati ? titoloRichiesta(dati.richiesta) : 'Richiesta'}>
        {dati === undefined ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : dati === null || ['bozza', 'annullata'].includes(dati.richiesta.stato) ? (
          <div className="scheda">Questa richiesta non c’è, oppure è stata ritirata.</div>
        ) : (
          <Contenuto key={id} dati={dati} carica={carica} />
        )}
      </Pagina>
    </>
  )
}

function Contenuto({ dati, carica }: { dati: DatiRichiesta; carica: () => Promise<unknown> }) {
  const d = dati.richiesta
  const { squadra, triumvirato } = useUtente()
  const mia = squadra?.id === d.squadra
  const riapribile =
    d.tipo === 'estiva' && d.stato === 'approvata' && (dati.stagione?.asta_il ?? '') >= oggi()
  return (
    <>
      <p className="sottotitolo">
        {dati.squadra} <EtichettaDichiarazione stato={d.stato} />
      </p>
      <p className="nota">
        Stagione {dati.stagione?.nome ?? d.stagione}. Inviata da {d.autore} il{' '}
        {dataOra(d.inviata_il!)}.
      </p>
      {d.stato === 'respinta' && (
        <Avviso tono="errore" titolo="Respinta">
          {d.motivo}
        </Avviso>
      )}
      {d.tipo === 'svincolo' ? (
        <RiepilogoSvincolo d={d} />
      ) : d.tipo === 'contratto' ? (
        <ul className="righe">
          <li className="riga">
            <span className="riga-testo">
              <strong>{d.giocatori[0]?.nome}</strong>
              <small>Scade il {dataEstesa(scadenzaContratto(d.stagione, d.anni!))}</small>
            </span>
            <span className="etichetta tono-ok">{d.anni} ANNI</span>
          </li>
        </ul>
      ) : d.tipo === 'clausole' ? (
        <ul className="righe">
          {d.giocatori.map((g) => (
            <li key={g.giocatore} className="riga">
              <span className="riga-testo">{g.nome}</span>
              <strong>{numero(g.importo!)} cr</strong>
            </li>
          ))}
        </ul>
      ) : (
        <RiepilogoDichiarazione
          giocatori={d.giocatori}
          obiettivo={d.obiettivo}
          regole={dati.regole}
        />
      )}
      {mia && d.stato === 'inviata' && d.tipo !== 'estiva' && <Ritiro id={d.id} carica={carica} />}
      {triumvirato && d.stato === 'inviata' && dati.daVerificare.length > 0 && (
        <Avviso titolo="Età da verificare">
          {dati.daVerificare.join(', ')}: manca la data di nascita, controlla che sia un U21.
        </Avviso>
      )}
      {triumvirato &&
        (d.stato === 'inviata' || riapribile) &&
        (mia ? (
          <Avviso tono="info" titolo="Non puoi deciderla tu">
            È della tua squadra: serve un altro membro del Triumvirato.
          </Avviso>
        ) : (
          <Decisione id={d.id} inviata={d.stato === 'inviata'} carica={carica} />
        ))}
    </>
  )
}

/** Finché il Triumvirato non decide, chi l'ha inviata può ripensarci. */
function Ritiro({ id, carica }: { id: number; carica: () => Promise<unknown> }) {
  const { attesa, esito, esegui } = useAzione(carica)
  return (
    <div className="conferma">
      <MostraEsito esito={esito} />
      <button
        className="pulsante secondario"
        disabled={attesa}
        onClick={() =>
          void esegui(async () => {
            await ritiraDichiarazione(id)
            return {}
          })
        }
      >
        Ritira la richiesta
      </button>
    </div>
  )
}

/** Approva o respingi una richiesta inviata; riapri una dichiarazione già approvata. */
function Decisione(p: { id: number; inviata: boolean; carica: () => Promise<unknown> }) {
  const [scrive, setScrive] = useState(false)
  const [motivo, setMotivo] = useState('')
  const { attesa, esito, esegui } = useAzione(p.carica)
  const no = p.inviata ? 'Respingi' : 'Riapri'
  if (scrive)
    return (
      <form
        className="scheda conferma"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void esegui(async () => {
            await (p.inviata ? respingiRichiesta : riapriRichiesta)(p.id, motivo)
            setScrive(false)
            setMotivo('')
            return {}
          })
        }}
      >
        <Campo
          etichetta={p.inviata ? 'Perché la respingi?' : 'Perché la riapri?'}
          nota={
            p.inviata
              ? 'Lo legge la squadra che l’ha inviata.'
              : 'Torna una bozza della squadra e i suoi crediti si annullano.'
          }
          required
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
        />
        <MostraEsito esito={esito} />
        <div className="azioni">
          <button className="pulsante" disabled={attesa || !motivo.trim()}>
            Sì, {no.toLowerCase()}
          </button>
          <button type="button" className="pulsante secondario" onClick={() => setScrive(false)}>
            Annulla
          </button>
        </div>
      </form>
    )
  return (
    <div className="conferma">
      <MostraEsito esito={esito} />
      <div className="azioni">
        {p.inviata && (
          <button
            className="pulsante"
            disabled={attesa}
            onClick={() =>
              void esegui(async () => {
                await approvaRichiesta(p.id)
                return {}
              })
            }
          >
            Approva
          </button>
        )}
        <button className="pulsante secondario" disabled={attesa} onClick={() => setScrive(true)}>
          {no}
        </button>
      </div>
    </div>
  )
}
