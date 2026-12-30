import { useCallback, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { diGestione } from '../avvisi'
import { Avviso } from '../componenti/Avviso'
import { ElencoAvvisi } from '../componenti/ElencoAvvisi'
import { StatoLettura } from '../componenti/Esito'
import { Giorno } from '../componenti/Giorno'
import { Icona } from '../componenti/Icona'
import { Numeri } from '../componenti/Numeri'
import { Pagina } from '../componenti/Pagina'
import { Stemma, Stemmi } from '../componenti/Stemma'
import { useDati } from '../dati'
import { dataEstesa, numero } from '../formato'
import { leggiHome, type DatiHome } from '../home'
import type { Squadra } from '../rose'
import { TIPI_SCADENZA } from '../scadenze'
import { riassunto } from '../trattative'

export function Home() {
  const utente = useUtente()
  const squadra = utente.squadra?.id
  const leggi = useCallback(() => leggiHome(squadra), [squadra])
  const { dati, errore, carica } = useDati(leggi)
  return (
    <Pagina
      titolo={utente.squadra?.nome ?? `Ciao, ${utente.nome}`}
      nome="Home"
      figura={
        utente.squadra && <Stemma id={utente.squadra.id} nome={utente.squadra.nome} lato={64} />
      }
      sotto={`Ciao, ${utente.nome}`}
      evidenza={dati?.mia && <MieiNumeri dati={dati} mia={dati.mia} />}
    >
      {dati ? <Contenuto dati={dati} /> : <StatoLettura errore={errore} carica={carica} />}
    </Pagina>
  )
}

function MieiNumeri({ dati: { limiti }, mia }: { dati: DatiHome; mia: Squadra }) {
  const contratti = [...mia.rosa, ...mia.ceduti].filter(
    (g) => g.proprietaria === mia.id && g.contratto_al,
  ).length
  return (
    <Numeri
      voci={[
        { nome: 'Valore rosa', valore: numero(mia.valore), a: `/bilanci/${mia.id}` },
        {
          nome: 'Giocatori',
          valore: `${mia.rosa.length}/${limiti.rosa_max}`,
          a: `/rose/${mia.id}`,
          parte: mia.rosa.length / limiti.rosa_max,
        },
        {
          nome: 'Contratti',
          valore: `${contratti}/${limiti.slot_ordinari}`,
          a: '/altro/contratti',
          parte: contratti / limiti.slot_ordinari,
        },
      ]}
    />
  )
}

function Contenuto({ dati }: { dati: DatiHome }) {
  const { mia } = dati
  const fare = dati.avvisi.filter((a) => a.genere === 'fare' && !diGestione(a))
  const gestione = dati.avvisi.filter(diGestione)
  const informazioni = dati.avvisi.length - fare.length - gestione.length
  return (
    <>
      {mia && mia.fuoriLimite.length > 0 && (
        <Avviso tono="errore" titolo="La tua rosa è fuori limite" regola="7 e 17">
          {mia.fuoriLimite.join('. ')}.
        </Avviso>
      )}
      <div className="scheda fase">
        {dati.prossima && <Giorno data={dati.prossima.data} />}
        <div>
          <strong>{dati.fase}</strong>
          <p>
            {dati.prossima
              ? `Prossima data: ${dataEstesa(dati.prossima.data)}, ${dati.prossima.testo}.`
              : 'Non ci sono altre date fissate.'}
          </p>
        </div>
      </div>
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
                  figura={<Giorno data={s.data} />}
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
                    figura={
                      <Stemmi
                        squadre={[t.proponente, t.altra].map((s) => [s, dati.squadre.get(s)])}
                      />
                    }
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

type Voce = { a: string; figura?: ReactNode; titolo: string; nota?: string }

function Voce({ a, figura, titolo, nota }: Voce) {
  return (
    <li>
      <Link className="riga" to={a}>
        {figura}
        <span className="riga-testo">
          <strong>{titolo}</strong>
          {nota && <small className="testo-breve">{nota}</small>}
        </span>
        <Icona nome="avanti" lato={18} />
      </Link>
    </li>
  )
}
