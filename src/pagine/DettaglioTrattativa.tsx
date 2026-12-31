import { useCallback, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Allegati } from '../componenti/Allegati'
import { Avviso } from '../componenti/Avviso'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { MostraCondizioni } from '../componenti/Condizioni'
import { Correzione, Verifiche } from '../componenti/Decisioni'
import { Esiti, RisolviCondizioni } from '../componenti/Esiti'
import { EtichettaStato } from '../componenti/EtichettaStato'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { Stemma, Stemmi } from '../componenti/Stemma'
import { useAzione, useDati } from '../dati'
import { conSegno, dataEstesa, dataOra, numero } from '../formato'
import { leggiDettaglio, riassunto, ritira, statoMostrato, type DatiDettaglio } from '../trattative'

export function DettaglioTrattativa() {
  const id = Number(useParams().trattativa)
  const leggi = useCallback(() => leggiDettaglio(id), [id])
  const { dati, errore, carica } = useDati(leggi)
  const filtri = (useLocation().state as { filtri?: string } | null)?.filtri
  const t = dati?.trattativa
  return (
    <>
      <Link
        className="indietro"
        to={
          t && t.stato !== 'bozza'
            ? { pathname: `/mercato/sessione/${t.sessione ?? 'altre'}`, search: filtri }
            : '/mercato'
        }
      >
        <Icona nome="indietro" lato={18} /> {dati?.sessione ?? 'Mercato'}
      </Link>
      <Pagina
        titolo={t ? riassunto(t) : 'Trattativa'}
        figura={
          t &&
          t.stato !== 'bozza' && (
            <Stemmi squadre={[t.proponente, t.altra].map((s) => [s, dati.squadre.get(s)])} />
          )
        }
        sotto={
          t && (
            <>
              <EtichettaStato t={t} />{' '}
              {dati.sessione ?? (t.codice && `${t.codice}, di prima dell’app`)}
            </>
          )
        }
      >
        {dati === undefined ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : dati === null ? (
          <div className="scheda">Questa trattativa non esiste.</div>
        ) : t!.stato === 'bozza' ? (
          <div className="scheda">
            <p>È ancora una bozza.</p>
            <Link to={`/mercato/bozza/${id}`}>Continua a scriverla</Link>
          </div>
        ) : (
          <Contenuto key={id} dati={dati} carica={carica} />
        )}
      </Pagina>
    </>
  )
}

function Contenuto({ dati, carica }: { dati: DatiDettaglio; carica: () => Promise<unknown> }) {
  const t = dati.trattativa
  const { squadra, triumvirato } = useUtente()
  const mia = squadra?.id === t.proponente
  const coinvolta = mia || squadra?.id === t.altra
  return (
    <>
      <div className="colonne">
        <div>
          <Cede dati={dati} squadra={t.proponente} crediti={t.crediti_proponente} />
          <Cede dati={dati} squadra={t.altra} crediti={t.crediti_altra} />
        </div>
        <div>
          <MostraCondizioni
            condizioni={t.condizioni}
            controllo_il={t.controllo_il}
            condizioni_chiuse={t.condizioni_chiuse}
          >
            {statoMostrato(t) === 'effettiva' && (
              <RisolviCondizioni
                key={dati.esiti.length}
                dati={dati}
                triumvirato={triumvirato}
                coinvolta={coinvolta}
                carica={carica}
              />
            )}
          </MostraCondizioni>
          <Esiti dati={dati} />
          <section>
            <h2>Data di effetto</h2>
            <div className="scheda">
              {t.effetto_il ? dataEstesa(t.effetto_il) : 'Non registrata'}
            </div>
          </section>
          <section>
            <h2>Percorso</h2>
            <ul className="righe">
              {dati.passaggi.map((p) => (
                <li key={p.id} className="riga">
                  <span className="riga-testo">
                    <strong>
                      {p.stato[0]!.toUpperCase() + p.stato.slice(1)}
                      {p.chi && ` da ${p.chi}`}
                    </strong>
                    <small>{dataOra(p.quando)}</small>
                    {p.nota && <small>Motivo: {p.nota}</small>}
                  </span>
                </li>
              ))}
              {t.codice && (
                <li className="riga">
                  <span className="riga-testo">
                    <strong>Caricata con i dati iniziali</strong>
                  </span>
                </li>
              )}
              {t.stato === 'proposta' && (
                <li className="riga">
                  <span className="riga-testo">
                    <strong>Approvazione del Triumvirato</strong>
                    <small>In attesa</small>
                  </span>
                </li>
              )}
            </ul>
          </section>
          <Allegati
            trattativa={t.id}
            allegati={dati.allegati}
            aggiunge={coinvolta || triumvirato}
            carica={carica}
          />
          {t.stato === 'approvata' && <Movimenti dati={dati} />}
        </div>
      </div>
      {t.stato === 'proposta' && (
        <Verifiche t={t} decide={triumvirato} coinvolta={coinvolta} carica={carica} />
      )}
      {mia && t.stato === 'proposta' && <Ritiro id={t.id} carica={carica} />}
      {triumvirato && !coinvolta && t.stato === 'approvata' && (
        <Correzione key={t.crediti_proponente - t.crediti_altra} dati={dati} carica={carica} />
      )}
    </>
  )
}

function Movimenti({ dati }: { dati: DatiDettaglio }) {
  return (
    <section>
      <h2>Crediti registrati</h2>
      <ul className="righe">
        {dati.movimenti.map((m) => (
          <li key={m.id} className="riga">
            <span className="riga-testo">
              <strong>{dati.squadre.get(m.squadra)}</strong>
              <small>
                {m.descrizione}, {dataEstesa(m.data)}
              </small>
            </span>
            <strong>{conSegno(m.importo)}</strong>
          </li>
        ))}
        {dati.movimenti.length === 0 && <li className="riga">Nessuno: scambio alla pari.</li>}
      </ul>
    </section>
  )
}

function Cede(p: { dati: DatiDettaglio; squadra: number; crediti: number }) {
  const giocatori = p.dati.trattativa.giocatori.filter((g) => g.da === p.squadra)
  return (
    <section>
      <h2 className="con-stemma">
        <Stemma id={p.squadra} nome={p.dati.squadre.get(p.squadra) ?? ''} lato={26} />
        {p.dati.squadre.get(p.squadra)} cede
      </h2>
      <ul className="righe">
        {giocatori.map((g) => (
          <li key={g.giocatore}>
            <Link className="riga" to={`/rose/giocatore/${g.giocatore}`}>
              <span className="riga-testo">
                <strong>{g.nome}</strong>
                <small>
                  {g.prestito_al
                    ? `In prestito fino al ${dataEstesa(g.prestito_al)}`
                    : 'A titolo definitivo'}
                </small>
              </span>
              <Icona nome="avanti" lato={18} />
            </Link>
          </li>
        ))}
        {p.crediti > 0 && (
          <li className="riga">
            <span className="riga-testo">
              <strong>{numero(p.crediti)} cr</strong>
            </span>
          </li>
        )}
        {giocatori.length === 0 && p.crediti === 0 && <li className="riga">Niente.</li>}
      </ul>
    </section>
  )
}

function Ritiro({ id, carica }: { id: number; carica: () => Promise<unknown> }) {
  const [chiede, setChiede] = useState<'ritira' | 'modifica'>()
  const { attesa, esito, esegui } = useAzione(carica)
  const vai = useNavigate()
  const modifica = chiede === 'modifica'
  return (
    <div className="conferma">
      {chiede && (
        <Avviso titolo={modifica ? 'Modificare la proposta?' : 'Ritirare la proposta?'}>
          {modifica
            ? 'Questa viene annullata e lo stesso accordo torna in una bozza. Poi va proposta di nuovo, a mercato aperto.'
            : 'Resta visibile a tutti come annullata. Per rifarla ne serve una nuova.'}
        </Avviso>
      )}
      <MostraEsito esito={esito} />
      <div className="azioni">
        {chiede ? (
          <>
            <button
              className="pulsante"
              disabled={attesa}
              onClick={() =>
                void esegui(async () => {
                  const bozza = await ritira(id, modifica)
                  if (bozza) await vai(`/mercato/bozza/${bozza}`, { replace: true })
                  return {}
                })
              }
            >
              {modifica ? 'Sì, modifica' : 'Sì, ritira'}
            </button>
            <button className="pulsante secondario" onClick={() => setChiede(undefined)}>
              No, lasciala
            </button>
          </>
        ) : (
          <>
            <button className="pulsante secondario" onClick={() => setChiede('modifica')}>
              Modifica
            </button>
            <button className="pulsante secondario" onClick={() => setChiede('ritira')}>
              Ritira
            </button>
          </>
        )}
      </div>
    </div>
  )
}
