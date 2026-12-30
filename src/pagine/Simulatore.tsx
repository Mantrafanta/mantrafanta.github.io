import { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Ruoli } from '../componenti/Giocatore'
import { Icona } from '../componenti/Icona'
import { NumeriSlot } from '../componenti/NumeriSlot'
import { Pagina } from '../componenti/Pagina'
import { useAzione, useDati } from '../dati'
import { ammessi, type Come } from '../dichiarazioni'
import { dataEstesa, numero } from '../formato'
import {
  calcola,
  leggiProva,
  leggiSimulatore,
  salvaProva,
  usaPerDichiarazione,
  VUOTA,
  type DatiSimulatore,
  type Prova,
  type Simulabile,
} from '../simulatore'
import { postiLiberi } from '../slot'

export function Simulatore() {
  const { squadra } = useUtente()
  return (
    <>
      <Link className="indietro" to="/bilanci">
        <Icona nome="indietro" lato={18} /> Bilanci
      </Link>
      <Pagina titolo="Simulatore">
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
  const leggi = useCallback(() => leggiSimulatore(squadra), [squadra])
  const { dati, errore, carica } = useDati(leggi)
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  return <Contenuto squadra={squadra} dati={dati} />
}

const COME: Record<Come, (c: Simulabile) => string> = {
  contratto: () => 'Contratto',
  conferma: (c) => `Conferma, ${numero(c.conferma!)} cr`,
  estivo: () => 'Acquisto estivo',
  u21: (c) => (c.u21 ? 'U21' : 'U21, da verificare'),
}

function Contenuto({ squadra, dati }: { squadra: number; dati: DatiSimulatore }) {
  const vai = useNavigate()
  const [prova, setProva] = useState(() => leggiProva(squadra, dati))
  const { attesa, esito, esegui } = useAzione(async () => {})
  const r = calcola(dati, prova)
  const { regole, oggi } = dati
  const cambia = (p: Prova) => {
    setProva(p)
    salvaProva(squadra, dati.stagione, p)
  }
  const contrattiOggi = [...oggi.rosa, ...oggi.ceduti].filter(
    (g) => g.proprietaria === squadra && g.contratto_al,
  ).length
  const confronto: [string, number, number][] = [
    ['Giocatori', oggi.rosa.length, r.restano],
    ['Valore rosa', oggi.valore, r.valore],
    ['Contratti', contrattiOggi, r.contratti],
  ]
  return (
    <>
      <p className="nota-pagina">
        Prova chi tenere per la stagione {dati.nome}. Non cambia nessun dato e la prova resta su
        questo dispositivo.
        {dati.fissata
          ? ` L’asta è il ${dataEstesa(dati.asta)}.`
          : ` La data dell’asta non c’è ancora: qui si conta il ${dataEstesa(dati.asta)}.`}
      </p>
      <div className="colonne">
        <div className="riepilogo-fisso simulazione">
          <NumeriSlot
            voci={[
              ['Slot 8+3', r.slot.totale, r.slot.massimo],
              ['Conferme', r.conferme, regole.slot_extra],
              ['Contratti', r.contratti, regole.slot_ordinari],
            ]}
          />
          {r.problemi.length > 0 ? (
            <Avviso tono="errore" titolo="Fuori limite" regola="12.1 e 12.3">
              {r.problemi.join('. ')}.
            </Avviso>
          ) : (
            <p className="nota">{postiLiberi(r.slot)}</p>
          )}
          <div className="tabella conferma">
            <table aria-label="Confronto">
              <thead>
                <tr>
                  <th scope="col" aria-label="Voce" />
                  <th scope="col" className="numero">
                    Oggi
                  </th>
                  <th scope="col" className="numero">
                    Prima dell’asta
                  </th>
                </tr>
              </thead>
              <tbody>
                {confronto.map(([nome, prima, dopo]) => (
                  <tr key={nome}>
                    <th scope="row">{nome}</th>
                    <td className="numero">{numero(prima)}</td>
                    <td className="numero">
                      <strong>{numero(dopo)}</strong>
                    </td>
                  </tr>
                ))}
                <tr>
                  <th scope="row">Costo delle conferme</th>
                  <td />
                  <td className="numero">
                    <strong>{numero(r.costo)} cr</strong>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="nota">
            I crediti per l’asta li trovi su Leghe: da quelli togli il costo delle conferme.
          </p>
          <MostraEsito esito={esito} />
          <div className="azioni conferma">
            {dati.aperte && (
              <button
                className="pulsante"
                disabled={attesa || r.problemi.length > 0}
                onClick={() =>
                  void esegui(async () => {
                    await usaPerDichiarazione(squadra, prova)
                    return {}
                  }).then((riuscito) => riuscito && vai('/altro/dichiarazione'))
                }
              >
                Usa per la dichiarazione
              </button>
            )}
            <button
              className="pulsante secondario"
              disabled={Object.keys(prova.come).length === 0}
              onClick={() => cambia(VUOTA)}
            >
              Ricomincia
            </button>
          </div>
          <p className="nota">
            {dati.aperte
              ? 'Sostituisce le scelte della tua bozza, che potrai ancora cambiare prima di inviarla.'
              : 'Quando si aprono le dichiarazioni, da qui potrai portarci le tue scelte.'}
          </p>
        </div>
        <section className="scelte-simulate">
          <h2>La tua rosa alla prossima asta</h2>
          <ul className="righe">
            {dati.candidati.map((c) => (
              <Riga
                key={c.giocatore}
                c={c}
                come={prova.come[c.giocatore]}
                anni={prova.contratti[c.giocatore]}
                scegli={(come) =>
                  cambia({
                    come: con(prova.come, c.giocatore, come),
                    contratti: come
                      ? prova.contratti
                      : con(prova.contratti, c.giocatore, undefined),
                  })
                }
                contratto={(anni) =>
                  cambia({ ...prova, contratti: con(prova.contratti, c.giocatore, anni) })
                }
              />
            ))}
            {dati.candidati.length === 0 && <li className="riga">Nessun giocatore.</li>}
          </ul>
          <p className="scheda salvataggio solo-telefono" aria-hidden="true">
            <strong>
              Slot {r.slot.totale}/{r.slot.massimo}
            </strong>
            , conferme {r.conferme}/{regole.slot_extra} per {numero(r.costo)} cr
          </p>
        </section>
      </div>
    </>
  )
}

/** Una copia con la scelta nuova; senza valore la scelta si toglie. */
function con<T>(scelte: Record<number, T>, giocatore: number, valore: T | undefined) {
  const copia = { ...scelte }
  if (valore === undefined) delete copia[giocatore]
  else copia[giocatore] = valore
  return copia
}

function Riga(p: {
  c: Simulabile
  come: Come | undefined
  anni: 2 | 3 | undefined
  scegli: (come: Come | undefined) => void
  contratto: (anni: 2 | 3 | undefined) => void
}) {
  const { c } = p
  const possibili = ammessi(c)
  return (
    <li>
      <div className="riga">
        <Ruoli ruoli={c.ruoli} />
        <span className="riga-testo">
          <strong>{c.nome}</strong>
          <small>Prezzo {numero(c.prezzo)}</small>
          {possibili.length === 0 && !c.contratto_anni && <small>{c.conferma_no}</small>}
        </span>
        {c.contratto_anni ? (
          <span className="etichetta tono-ok">{c.contratto_anni} ANNI</span>
        ) : possibili.length === 0 ? (
          <span className="etichetta">Non si può</span>
        ) : (
          <span className="scelta-breve">
            <select
              aria-label={`Scelta per ${c.nome}`}
              value={p.come ?? ''}
              data-attivo={p.come}
              onChange={(e) => p.scegli((e.target.value || undefined) as Come | undefined)}
            >
              <option value="">Torna all’asta</option>
              {possibili.map((x) => (
                <option key={x} value={x}>
                  {COME[x](c)}
                </option>
              ))}
            </select>
            {p.come && !c.contratto_no && (
              <select
                aria-label={`Contratto dopo l’asta per ${c.nome}`}
                value={p.anni ?? ''}
                data-attivo={p.anni}
                onChange={(e) =>
                  p.contratto(e.target.value ? (Number(e.target.value) as 2 | 3) : undefined)
                }
              >
                <option value="">Senza contratto</option>
                <option value="2">Poi 2 ANNI</option>
                <option value="3">Poi 3 ANNI</option>
              </select>
            )}
          </span>
        )}
      </div>
    </li>
  )
}
