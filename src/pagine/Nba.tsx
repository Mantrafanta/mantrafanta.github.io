import { useState } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { ConMotivo } from '../componenti/ConMotivo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Numeri } from '../componenti/Numeri'
import { Tabella, type Colonna } from '../componenti/Tabella'
import { useAzione, useDati } from '../dati'
import { conSegno, numero } from '../formato'
import { annullaNba, confermaNba, leggiNba, totaleLega, type DatiNba, type RigaNba } from '../nba'
import { useSchermoLargo } from '../schermo'
import { SoloTriumvirato } from './SoloAdmin'

export function Nba() {
  return (
    <SoloTriumvirato titolo="NBA">
      <Contenuto />
    </SoloTriumvirato>
  )
}

function Contenuto() {
  const { dati, errore, carica } = useDati(leggiNba)
  const { admin } = useUtente()
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  if (dati.manca) {
    return (
      <Avviso tono="info" titolo="L’NBA non si può ancora calcolare">
        {dati.manca}.{admin && <Collegamento manca={dati.manca} />}
      </Avviso>
    )
  }
  const totale = totaleLega(dati.righe)
  return (
    <>
      <p className="sottotitolo">Stagione {dati.stagione.nome}</p>
      <Numeri
        voci={[
          ['Lega', numero(totale)],
          ['Obiettivo', numero(dati.obiettivo)],
          ['Da distribuire', conSegno(dati.obiettivo - totale)],
        ]}
      />
      <p className="nota-pagina">
        La Lega vale le rose più i crediti residui letti su Leghe. Contratti e U21 contano al FVM di
        giugno, gli altri al prezzo.
      </p>
      {dati.senza_fvm.length > 0 && (
        <Avviso titolo="Senza FVM di giugno">
          {dati.senza_fvm.join(', ')}: non {dati.senza_fvm.length === 1 ? 'è' : 'sono'} più in
          lista, quindi {dati.senza_fvm.length === 1 ? 'conta' : 'contano'} al prezzo.
        </Avviso>
      )}
      <Importi dati={dati} />
      {dati.confermato ? (
        <>
          <div className="conferma">
            <Avviso tono="ok" titolo="NBA confermato">
              Riporta questi crediti su Leghe.
            </Avviso>
          </div>
          <ConMotivo
            apri="Annulla l’NBA"
            conferma="Sì, annulla"
            domanda="Perché lo annulli?"
            nota="Si annulla per tutte le squadre con movimenti contrari. Poi si può ricalcolare."
            azione={annullaNba}
            carica={carica}
          />
        </>
      ) : (
        <Conferma dati={dati} carica={carica} />
      )}
    </>
  )
}

function Collegamento({ manca }: { manca: string }) {
  return manca.includes('lista calciatori') ? (
    <>
      {' '}
      <Link to="/altro/importazione">Importa il file</Link>
    </>
  ) : (
    <>
      {' '}
      <Link to="/altro/dati-leghe">Vai ai dati da Leghe</Link>
    </>
  )
}

function Importi({ dati }: { dati: DatiNba }) {
  const largo = useSchermoLargo()
  const nome = (r: RigaNba) => dati.squadre.get(r.squadra)!
  const colonne: Colonna<RigaNba>[] = [
    { nome: 'Pos.', valore: (r) => r.posizione },
    { nome: 'Squadra', valore: nome },
    { nome: 'Rosa', valore: (r) => r.valore_rosa, mostra: (r) => numero(r.valore_rosa) },
    { nome: 'Crediti', valore: (r) => r.crediti, mostra: (r) => numero(r.crediti) },
    { nome: 'Partenza', valore: (r) => r.base, mostra: (r) => conSegno(r.base) },
    { nome: 'Quota', valore: (r) => r.quota, mostra: (r) => conSegno(r.quota) },
    {
      nome: 'NBA',
      valore: (r) => r.importo,
      mostra: (r) => <strong>{conSegno(r.importo)}</strong>,
    },
  ]
  if (largo) {
    return <Tabella titolo="NBA" colonne={colonne} righe={dati.righe} chiave={(r) => r.squadra} />
  }
  return (
    <ul className="righe">
      {dati.righe.map((r) => (
        <li key={r.squadra} className="riga">
          <span className="riga-testo">
            <strong>
              {r.posizione}. {nome(r)}
            </strong>
            <small>
              Rosa {numero(r.valore_rosa)}, crediti {numero(r.crediti)}
            </small>
            <small>
              Partenza {conSegno(r.base)}, quota {conSegno(r.quota)}
            </small>
          </span>
          <span className="riga-numero">
            <strong>{conSegno(r.importo)}</strong>
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Vale per tutta la Lega: si conferma in due tocchi. */
function Conferma({ dati, carica }: { dati: DatiNba; carica: () => Promise<unknown> }) {
  const [sicuro, setSicuro] = useState(false)
  const { attesa, esito, esegui } = useAzione(carica)
  return (
    <div className="scheda conferma">
      <p>
        {sicuro
          ? 'Da qui in poi dati di fine stagione e crediti di giugno non si cambiano più, a meno di annullare l’NBA.'
          : 'La partenza dipende dalla posizione, la quota è uguale per tutti e porta la Lega esattamente all’obiettivo.'}
      </p>
      <MostraEsito esito={esito} />
      <div className="azioni">
        {sicuro ? (
          <button
            key="si"
            className="pulsante"
            disabled={attesa}
            onClick={() =>
              void esegui(async () => {
                await confermaNba(dati.righe)
                return {}
              }).then((fatto) => !fatto && void carica())
            }
          >
            Sì, conferma per tutti
          </button>
        ) : (
          <button key="chiedi" className="pulsante" onClick={() => setSicuro(true)}>
            Conferma l’NBA
          </button>
        )}
        {sicuro && (
          <button className="pulsante secondario" onClick={() => setSicuro(false)}>
            No, torna indietro
          </button>
        )}
      </div>
    </div>
  )
}
