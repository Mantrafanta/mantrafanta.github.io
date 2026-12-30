import { useState } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { dettaglioCondizione, titoloCondizione } from '../condizioni'
import { useAzione } from '../dati'
import { esercita, puoEsercitare, rinuncia, type Diritto } from '../diritti'
import { dataEstesa, numero } from '../formato'
import { oggi } from '../prestiti'
import type { DatiDettaglio } from '../trattative'
import { Avviso } from './Avviso'
import { MostraEsito } from './Esito'

const ETICHETTE: Record<Diritto['stato'], [string, string]> = {
  futuro: ['non ancora', ''],
  aperto: ['aperto', 'tono-info'],
  esercitato: ['esercitato', 'tono-ok'],
  scaduto: ['scaduto', ''],
  decaduto: ['non vale più', ''],
  sospeso: ['perso per ora', 'tono-avviso'],
}

/** Riscatti, recompra e proroghe di una trattativa approvata, con il pulsante per chi può esercitarli. */
export function Diritti({ dati, carica }: { dati: DatiDettaglio; carica: () => Promise<unknown> }) {
  if (dati.diritti.length === 0) return null
  return (
    <section>
      <h2>Riscatti, recompra e proroghe</h2>
      <ul className="righe">
        {dati.diritti.map((d) => (
          <Voce key={d.id} d={d} dati={dati} carica={carica} />
        ))}
      </ul>
    </section>
  )
}

function Voce(p: { d: Diritto; dati: DatiDettaglio; carica: () => Promise<unknown> }) {
  const { d, dati } = p
  const mia = useUtente().squadra?.id
  const [chiede, setChiede] = useState(false)
  const { attesa, esito, esegui } = useAzione(p.carica)
  const t = dati.trattativa
  const c = t.condizioni.find((x) => x.id === d.id)!
  const nome = t.giocatori.find((g) => g.giocatore === d.giocatore)?.nome
  const squadra = (id: number) => dati.squadre.get(id)
  const [etichetta, tono] = ETICHETTE[d.stato]
  const altra = d.titolare === d.cedente ? d.ricevente : d.cedente
  const daAsta = oggi().slice(5) >= '06-30' && oggi().slice(5) < '10-01'
  return (
    <li>
      <div className="riga">
        <span className="riga-testo">
          <strong>{titoloCondizione(c)}</strong>
          <small>{dettaglioCondizione({ ...c, scadenza: d.entro }, t.giocatori, squadra)}</small>
          {d.esercitata_il && (
            <small>
              Esercitato il {dataEstesa(d.esercitata_il)}
              {!d.registrato && ': il passaggio aspetta la data dell’asta principale'}
            </small>
          )}
          {d.terzo && d.stato === 'aperto' && (
            <small>
              Un’altra squadra lo sta trattando: si risponde entro il {dataEstesa(d.terzo_entro!)}.{' '}
              <Link to={`/mercato/${d.terzo}`}>Vedi la trattativa</Link>
            </small>
          )}
        </span>
        <span className={`etichetta ${tono}`}>{etichetta}</span>
      </div>
      {puoEsercitare(d, mia) && (
        <div className="conferma">
          {chiede && (
            <Avviso titolo={d.tipo === 'proroga' ? 'Allungare il prestito?' : `Prendere ${nome}?`}>
              {squadra(d.titolare)} paga {numero(c.importo!)} cr a {squadra(altra)}
              {d.tipo === 'proroga'
                ? ` e il prestito di ${nome} dura fino al ${dataEstesa(c.fino_al!)}.`
                : ` e ${nome} diventa suo${daAsta ? ', dall’asta principale' : ' da oggi'}.`}{' '}
              Non si può annullare.
            </Avviso>
          )}
          <MostraEsito esito={esito} />
          <div className="azioni">
            <button
              className={chiede ? 'pulsante' : 'pulsante secondario'}
              disabled={attesa}
              onClick={() =>
                chiede
                  ? void esegui(async () => {
                      await esercita(d.id)
                      return {}
                    })
                  : setChiede(true)
              }
            >
              {chiede ? 'Sì, esercita' : d.tipo === 'obbligo' ? 'Registra il riscatto' : 'Esercita'}
            </button>
            {chiede && (
              <button className="pulsante secondario" onClick={() => setChiede(false)}>
                No
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

/** Per chi ha una recompra sul giocatore di una trattativa altrui: riprenderlo o lasciarlo andare. */
export function RispostaRecompra({ d, carica }: { d: Diritto; carica: () => Promise<unknown> }) {
  const { attesa, esito, esegui } = useAzione(carica)
  return (
    <div className="scheda conferma">
      <strong>Hai la recompra su questo giocatore</strong>
      <p>
        Puoi riprenderlo fino al {dataEstesa(d.terzo_entro!)}. Se rinunci, vale solo per questa
        trattativa: se non si conclude, la recompra resta tua.
      </p>
      <MostraEsito esito={esito} />
      <div className="azioni">
        <Link className="pulsante" to={`/mercato/${d.trattativa}`}>
          Vai alla recompra
        </Link>
        <button
          className="pulsante secondario"
          disabled={attesa}
          onClick={() =>
            void esegui(async () => {
              await rinuncia(d.id, d.terzo!)
              return {}
            })
          }
        >
          Rinuncio
        </button>
      </div>
    </div>
  )
}
