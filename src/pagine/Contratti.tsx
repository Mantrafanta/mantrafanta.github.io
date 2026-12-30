import { useCallback, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { contrattiAperti, dichiarazioniAperte, type Calendario } from '../calendario'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { EtichettaDichiarazione } from '../componenti/EtichettaStato'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Ruoli } from '../componenti/Giocatore'
import { Icona } from '../componenti/Icona'
import { NumeriSlot } from '../componenti/NumeriSlot'
import { Pagina } from '../componenti/Pagina'
import {
  chiediContratto,
  leggiContratti,
  scadenzaContratto,
  type DatiContratti,
} from '../contratti'
import { useAzione, useDati } from '../dati'
import { dataEstesa, dataOra } from '../formato'

export function Contratti() {
  const { squadra } = useUtente()
  return (
    <>
      <Link className="indietro" to="/altro">
        <Icona nome="indietro" lato={18} /> Altro
      </Link>
      <Pagina titolo="Contratti e conferme">
        {squadra ? (
          <Lettura squadra={squadra.id} />
        ) : (
          <div className="scheda">Non sei presidente di nessuna squadra.</div>
        )}
      </Pagina>
    </>
  )
}

function Lettura({ squadra }: { squadra: number }) {
  const leggi = useCallback(() => leggiContratti(squadra), [squadra])
  const { dati, errore, carica } = useDati(leggi)
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  return <Contenuto dati={dati} carica={carica} />
}

function Contenuto({ dati, carica }: { dati: DatiContratti; carica: () => Promise<unknown> }) {
  const stagione = dati.calendario.find((s) => s.stato === 'in_corso')!
  const limiti = dati.limiti[stagione.anno]!
  const aperte = dichiarazioniAperte(dati.calendario)
  const nuovi = contrattiAperti(dati.calendario)
  const durata = (anni: number) => dati.contratti.filter((g) => g.contratto_anni === anni).length
  return (
    <>
      <Avviso tono="info" titolo="Dichiarazione estiva" regola="12.1">
        {aperte
          ? `Quella della stagione ${aperte.nome} si invia entro il ${dataOra(aperte.dichiarazioni_al!)}.`
          : 'Si prepara prima dell’asta principale, quando il Triumvirato fissa la data.'}
      </Avviso>
      {aperte && (
        <Link className="pulsante largo" to="/altro/dichiarazione">
          Apri la dichiarazione
        </Link>
      )}
      <section>
        <h2>Contratti in corso, stagione {stagione.nome}</h2>
        <NumeriSlot
          voci={[
            ['Contratti', dati.contratti.length, limiti.slot_ordinari],
            ['3 ANNI', durata(3), limiti.triennali_max],
            ['2 ANNI', durata(2), limiti.biennali_max],
          ]}
        />
        <ul className="righe">
          {dati.contratti.map((g) => (
            <li key={g.giocatore}>
              <Link className="riga" to={`/rose/giocatore/${g.giocatore}`}>
                <Ruoli ruoli={g.ruoli} />
                <span className="riga-testo">
                  <strong>{g.nome}</strong>
                  <small>Scade il {dataEstesa(g.contratto_al!)}</small>
                </span>
                <span className="etichetta tono-ok">{g.contratto_anni} ANNI</span>
              </Link>
            </li>
          ))}
          {dati.contratti.length === 0 && <li className="riga">Nessun contratto.</li>}
        </ul>
      </section>
      <section>
        <h2>Contratti nuovi</h2>
        {nuovi ? (
          <Nuovo dati={dati} stagione={nuovi} carica={carica} />
        ) : (
          <div className="scheda">
            Si dichiarano dopo l’asta, fino al giorno deciso dal Triumvirato.
          </div>
        )}
        {dati.nuovi.length > 0 && (
          <ul className="righe conferma">
            {dati.nuovi.map((d) => (
              <li key={d.id}>
                <Link className="riga" to={`/altro/richieste/${d.id}`}>
                  <span className="riga-testo">
                    <strong>{d.giocatori[0]?.nome}</strong>
                    <small>{d.anni} ANNI</small>
                  </span>
                  <EtichettaDichiarazione stato={d.stato} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {dati.approvate.length > 0 && (
        <section>
          <h2>
            Dichiarazioni approvate,{' '}
            {dati.calendario.find((s) => s.anno === dati.approvate[0]!.stagione)?.nome}
          </h2>
          <ul className="righe">
            {dati.approvate.map((d) => (
              <li key={d.id}>
                <Link className="riga" to={`/altro/richieste/${d.id}`}>
                  <span className="riga-testo">
                    <strong>{d.nome}</strong>
                    <small>
                      {d.giocatori.length} {d.giocatori.length === 1 ? 'giocatore' : 'giocatori'}
                    </small>
                  </span>
                  <Icona nome="avanti" lato={18} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

/** Dopo l'asta: un giocatore alla volta, i limiti li controlla il database contando anche le richieste in attesa. */
function Nuovo(p: { dati: DatiContratti; stagione: Calendario; carica: () => Promise<unknown> }) {
  const [giocatore, setGiocatore] = useState('')
  const [anni, setAnni] = useState(2)
  const { attesa, esito, esegui } = useAzione(p.carica)
  const chiesti = p.dati.nuovi
    .filter((d) => d.stato === 'inviata')
    .flatMap((d) => d.giocatori.map((g) => g.giocatore))
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void esegui(async () => {
          await chiediContratto(Number(giocatore), anni)
          setGiocatore('')
          return { fatto: 'Richiesta inviata al Triumvirato' }
        })
      }}
    >
      <Campo
        etichetta="Giocatore"
        nota={`Fino al ${dataEstesa(p.stagione.contratti_al!)}. Chi ha già avuto un contratto con te non può averne un altro.`}
      >
        {(comuni) => (
          <select
            {...comuni}
            required
            value={giocatore}
            onChange={(e) => setGiocatore(e.target.value)}
          >
            <option value="">Scegli il giocatore</option>
            {p.dati.senza
              .filter((g) => !chiesti.includes(g.giocatore))
              .map((g) => (
                <option key={g.giocatore} value={g.giocatore}>
                  {g.nome}
                </option>
              ))}
          </select>
        )}
      </Campo>
      <ul className="righe" role="radiogroup" aria-label="Durata">
        {[2, 3].map((n) => (
          <li key={n}>
            <label className="spunta">
              <input type="radio" name="anni" checked={anni === n} onChange={() => setAnni(n)} />
              <span>
                <strong>{n} ANNI</strong>
                <small>Scade il {dataEstesa(scadenzaContratto(p.stagione.anno, n))}</small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <MostraEsito esito={esito} />
      <button className="pulsante conferma" disabled={attesa || !giocatore}>
        Chiedi il contratto
      </button>
    </form>
  )
}
