import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { ConfermaPerTutti } from '../componenti/ConfermaPerTutti'
import { ConMotivo } from '../componenti/ConMotivo'
import { StatoLettura } from '../componenti/Esito'
import { Tabella, type Colonna } from '../componenti/Tabella'
import { useDati } from '../dati'
import { conSegno, dataEstesa } from '../formato'
import {
  annullaFpf,
  confermaFpf,
  leggiFpf,
  nomeStagione,
  VOCI_FPF,
  vociFpf,
  type DatiFpf,
  type RigaFpf,
} from '../fpf'
import { useSchermoLargo } from '../schermo'
import { SoloTriumvirato } from './SoloAdmin'

export function Fpf() {
  return (
    <SoloTriumvirato titolo="FPF e fattore casa">
      <Contenuto />
    </SoloTriumvirato>
  )
}

function Contenuto() {
  const { dati, errore, carica } = useDati(leggiFpf)
  const { admin } = useUtente()
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  return (
    <>
      <p className="sottotitolo">Fattore casa {nomeStagione(dati.stagione + 1)}</p>
      <p className="nota-pagina">
        L’FPF parte dai crediti letti su Leghe dopo il mercato di gennaio e conta ciò che è entrato
        e uscito fino all’asta, tranne acquisti all’asta, conferme e bonus della dirigenza.
      </p>
      {dati.manca.length > 0 && (
        <Avviso tono="info" titolo="Non si può ancora confermare">
          {dati.manca.join('. ')}. I numeri qui sotto sono provvisori.
          {admin && dati.manca.some((m) => m.includes('gennaio')) && (
            <>
              {' '}
              <Link to="/altro/dati-leghe">Vai ai dati da Leghe</Link>
            </>
          )}
        </Avviso>
      )}
      <Totali dati={dati} />
      {dati.confermato ? (
        <>
          <div className="conferma">
            <Avviso tono="ok" titolo="FPF confermato">
              Imposta su Leghe il fattore casa delle squadre.
            </Avviso>
          </div>
          <ConMotivo
            apri="Annulla l’FPF"
            conferma="Sì, annulla"
            domanda="Perché lo annulli?"
            nota="Si annulla per tutte le squadre. Poi si può ricalcolare."
            azione={annullaFpf}
            carica={carica}
          />
        </>
      ) : (
        dati.manca.length === 0 && (
          <ConfermaPerTutti
            apri="Conferma l’FPF"
            nota={`Conta i movimenti dopo il ${dataEstesa(dati.dal)} e fino al ${dataEstesa(dati.al)}.`}
            avvertenza="Da qui in poi l’NBA e i crediti di gennaio non si cambiano più, a meno di annullare l’FPF."
            azione={() => confermaFpf(dati.righe)}
            carica={carica}
          />
        )
      )}
    </>
  )
}

const cambio = (r: RigaFpf) =>
  r.prima === r.dopo ? `resta ${conSegno(r.dopo)}` : `da ${conSegno(r.prima)} a ${conSegno(r.dopo)}`

function Totali({ dati }: { dati: DatiFpf }) {
  const largo = useSchermoLargo()
  const nome = (r: RigaFpf) => dati.squadre.get(r.squadra)!
  const righe = dati.righe.toSorted((a, b) => b.totale - a.totale)
  if (largo) {
    const colonne: Colonna<RigaFpf>[] = [
      { nome: 'Squadra', valore: nome },
      ...vociFpf
        // Le voci vuote per tutti non aiutano a leggere.
        .filter((v) => righe.some((r) => r.voci[v]))
        .map((v) => ({
          nome: VOCI_FPF[v],
          valore: (r: RigaFpf) => r.voci[v] ?? 0,
          mostra: (r: RigaFpf) => conSegno(r.voci[v] ?? 0),
        })),
      {
        nome: 'FPF',
        valore: (r) => r.totale,
        mostra: (r) => <strong>{conSegno(r.totale)}</strong>,
      },
      { nome: 'Fattore casa', valore: (r) => r.dopo, mostra: cambio },
    ]
    return <Tabella titolo="FPF" colonne={colonne} righe={righe} chiave={(r) => r.squadra} />
  }
  return (
    <ul className="righe">
      {righe.map((r) => (
        <li key={r.squadra} className="riga">
          <span className="riga-testo">
            <strong>{nome(r)}</strong>
            <small>
              {vociFpf
                .filter((v) => r.voci[v])
                .map((v) => `${VOCI_FPF[v]} ${conSegno(r.voci[v]!)}`)
                .join(', ') || 'Ancora nessuna voce'}
            </small>
          </span>
          <span className="riga-numero">
            <strong>{conSegno(r.totale)}</strong>
            <small>{cambio(r)}</small>
          </span>
        </li>
      ))}
    </ul>
  )
}
