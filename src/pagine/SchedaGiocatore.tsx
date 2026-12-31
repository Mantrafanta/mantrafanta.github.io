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
          È di {s.squadre[g.proprietaria]}. Il prestito finisce il {dataEstesa(g.prestito_al)}. Il
          valore conta solo per {s.squadre[g.proprietaria]}: per {s.squadre[g.squadra]} è zero.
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

/** Il costo è quello di Leghe, il FVM di giugno lo sa solo l'app: chi lo ha preso vale quello. */
function Costi({ s }: { s: Scheda }) {
  const { prezzo, costo, contratto_al } = s.oggi!
  const alFvm = costo !== null
  const conferma = s.costi?.conferma
  return (
    <section>
      <h2>Crediti</h2>
      <ul className="righe">
        <li className="riga">
          <span className="riga-testo">
            <strong>Costo</strong>
            <small>
              {alFvm ? 'Quello che risulta su Leghe' : 'Quello di Leghe, e il suo valore in rosa'}
            </small>
          </span>
          <strong>{numero(costo ?? prezzo)} cr</strong>
        </li>
        {(alFvm || contratto_al) && (
          <li className="riga">
            <span className="riga-testo">
              <strong>FVM di giugno</strong>
              <small>{notaFvm(alFvm, contratto_al)}</small>
            </span>
            <strong>{alFvm ? `${numero(prezzo)} cr` : '–'}</strong>
          </li>
        )}
        <li className="riga">
          <span className="riga-testo">
            <strong>Conferma</strong>
            <small>
              {contratto_al
                ? 'Non serve: è sotto contratto'
                : `Costa il ${s.percento?.conferma}% del ${alFvm ? 'valore' : 'costo'}`}
            </small>
          </span>
          {conferma != null && <strong>{numero(conferma)} cr</strong>}
        </li>
      </ul>
    </section>
  )
}

function notaFvm(alFvm: boolean, contrattoAl: string | null) {
  const cambia = contrattoAl && siAggiorna(contrattoAl)
  if (!alFvm)
    return cambia ? 'Lo prende il prossimo 1° giugno' : 'Non lo prende: il contratto è in scadenza'
  if (!contrattoAl) return 'Il suo valore in rosa'
  return `Il suo valore in rosa, ${cambia ? 'fino al prossimo 1° giugno' : 'fino alla scadenza del contratto'}`
}
