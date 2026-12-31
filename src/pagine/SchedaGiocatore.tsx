import { useCallback } from 'react'
import { Link, useParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { StatoLettura } from '../componenti/Esito'
import { nomeRuolo, Ruoli } from '../componenti/Giocatore'
import { Interruzione } from '../componenti/Interruzione'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { Maglia } from '../componenti/Stemma'
import { useDati } from '../dati'
import { dataEstesa, numero } from '../formato'
import { eta, leggiScheda, siAggiorna, type Scheda } from '../giocatore'

export function SchedaGiocatore() {
  const id = Number(useParams().giocatore)
  const leggi = useCallback(() => leggiScheda(id), [id])
  const { dati, errore, carica } = useDati(leggi)
  const squadra = dati?.oggi?.squadra
  return (
    <>
      <Link className="indietro" to={squadra ? `/rose/${squadra}` : '/rose'}>
        <Icona nome="indietro" lato={18} /> {squadra ? dati?.squadre[squadra] : 'Rose'}
      </Link>
      <Pagina
        titolo={dati?.nome ?? 'Giocatore'}
        figura={dati && <Maglia squadra={squadra} testo={nomeRuolo(dati.ruoli[0] ?? '–')} />}
        sotto={
          dati &&
          [dati.serie_a ?? 'Fuori listone', dati.nato_il && `${eta(dati.nato_il)} anni`]
            .filter(Boolean)
            .join(', ')
        }
        evidenza={
          dati && (
            <div className="ruoli-scheda">
              <Ruoli ruoli={dati.ruoli} />
              {dati.oggi?.u21 && <span className="etichetta tono-info">U21</span>}
            </div>
          )
        }
      >
        {dati === undefined ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : dati === null ? (
          <div className="scheda">Questo giocatore non esiste.</div>
        ) : (
          <Contenuto s={dati} carica={carica} />
        )}
      </Pagina>
    </>
  )
}

function Contenuto({ s, carica }: { s: Scheda; carica: () => Promise<unknown> }) {
  const { squadra, triumvirato } = useUtente()
  const g = s.oggi
  return (
    <>
      {!g && (
        <Avviso tono="info" titolo="Non è in nessuna rosa">
          Oggi nessuna squadra della Lega lo possiede.
        </Avviso>
      )}
      {g && !s.serie_a && (
        <Avviso titolo="Non è nell’ultimo listone">
          Se ha lasciato la Serie A, svincolo e sostituto si fanno su Leghe.
        </Avviso>
      )}
      {g?.prestito_al && (
        <Avviso tono="info" titolo={`In prestito a ${s.squadre[g.squadra]}`}>
          È di {s.squadre[g.proprietaria]}. Il prestito finisce il {dataEstesa(g.prestito_al)}.
        </Avviso>
      )}
      {g?.prestito_al &&
        triumvirato &&
        squadra?.id !== g.squadra &&
        squadra?.id !== g.proprietaria && (
          <Interruzione g={g} squadre={s.squadre} carica={carica} />
        )}
      {g?.contratto_al && (
        <Avviso tono="ok" titolo={`Sotto contratto: ${g.contratto_anni} ANNI`}>
          Scade il {dataEstesa(g.contratto_al)}.
        </Avviso>
      )}
      <div className="colonne">
        <div>
          {g && <Costi s={s} />}
          <section>
            <h2>FVM di Lega</h2>
            {s.fvm.length > 0 ? (
              <dl className="numeri">
                {s.fvm.map((f) => (
                  <div key={f.data}>
                    <dt>
                      {f.momento === 'giugno' ? 'Giugno' : 'Agosto'} {f.data.slice(0, 4)}
                    </dt>
                    <dd>{numero(f.valore)}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <div className="scheda">Nessun valore: non era nel listone dell’asta.</div>
            )}
          </section>
          {!s.nato_il && (
            <p className="nota">
              Manca la data di nascita: arriverà con la prossima lista calciatori.
            </p>
          )}
        </div>
        <section>
          <h2>Passaggi di proprietà</h2>
          <ul className="righe">
            {s.passaggi.map((p) => (
              <li key={p.id} className="riga">
                <span className="riga-testo">
                  <strong>{p.squadra}</strong>
                  <small>
                    {p.dal ? `Dal ${dataEstesa(p.dal)}` : 'Già in rosa all’avvio dell’app'}
                    {p.al && `, fino al ${dataEstesa(p.al)}`}
                  </small>
                </span>
                <strong>{numero(p.prezzo)} cr</strong>
              </li>
            ))}
            {s.passaggi.length === 0 && <li className="riga">Nessun passaggio.</li>}
          </ul>
        </section>
      </div>
    </>
  )
}

function Costi({ s }: { s: Scheda }) {
  const contratto = s.oggi!.contratto_al !== null
  const conferma = s.costi?.conferma
  return (
    <section>
      <h2>Crediti</h2>
      <ul className="righe">
        <li className="riga">
          <span className="riga-testo">
            <strong>{contratto ? 'Valore' : 'Prezzo'}</strong>
            {contratto && (
              <small>
                {siAggiorna(s.oggi!.contratto_al!)
                  ? 'Il prossimo 1° giugno diventa il nuovo FVM'
                  : 'Resta questo fino alla scadenza del contratto'}
              </small>
            )}
          </span>
          <strong>{numero(s.oggi!.prezzo)} cr</strong>
        </li>
        <li className="riga">
          <span className="riga-testo">
            <strong>Conferma</strong>
            <small>
              {contratto
                ? 'Non serve: è sotto contratto'
                : `Costa il ${s.percento?.conferma}% del prezzo`}
            </small>
          </span>
          {conferma != null && <strong>{numero(conferma)} cr</strong>}
        </li>
      </ul>
    </section>
  )
}
