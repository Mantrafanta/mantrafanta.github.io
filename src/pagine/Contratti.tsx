import { useCallback } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { dichiarazioniAperte } from '../calendario'
import { Avviso } from '../componenti/Avviso'
import { StatoLettura } from '../componenti/Esito'
import { Ruoli } from '../componenti/Giocatore'
import { Icona } from '../componenti/Icona'
import { NumeriSlot } from '../componenti/NumeriSlot'
import { Pagina } from '../componenti/Pagina'
import { leggiContratti, type DatiContratti } from '../contratti'
import { useDati } from '../dati'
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
  return <Contenuto dati={dati} />
}

function Contenuto({ dati }: { dati: DatiContratti }) {
  const stagione = dati.calendario.find((s) => s.stato === 'in_corso')!
  const limiti = dati.limiti[stagione.anno]!
  const aperte = dichiarazioniAperte(dati.calendario)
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
