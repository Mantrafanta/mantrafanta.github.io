import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { useDati } from '../dati'
import { leggiInviate, titoloRichiesta } from '../dichiarazioni'
import { leggiMercato, riassunto } from '../trattative'
import { SoloTriumvirato } from './SoloAdmin'

export function Approvazioni() {
  return (
    <SoloTriumvirato titolo="Approvazioni">
      <Coda />
    </SoloTriumvirato>
  )
}

const leggi = async () => {
  const [mercato, richieste] = await Promise.all([leggiMercato(), leggiInviate()])
  return { ...mercato, richieste }
}

/** Trattative e richieste delle squadre, dalla più vecchia. */
function Coda() {
  const mia = useUtente().squadra?.id
  const { dati, errore, carica } = useDati(leggi)
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  const coda = dati.trattative.filter((t) => t.stato === 'proposta').toReversed()
  return (
    <>
      <section>
        <h2>Trattative in attesa</h2>
        <Voci
          voci={coda.map((t) => ({
            a: `/mercato/${t.id}`,
            titolo: riassunto(t),
            nota: `${dati.squadre.get(t.proponente)}, ${dati.squadre.get(t.altra)}`,
            mia: mia === t.proponente || mia === t.altra,
          }))}
        />
      </section>
      <section>
        <h2>Richieste in attesa</h2>
        <Voci
          voci={dati.richieste.map((d) => ({
            a: `/altro/richieste/${d.id}`,
            titolo: titoloRichiesta(d),
            nota: dati.squadre.get(d.squadra)!,
            mia: mia === d.squadra,
          }))}
        />
      </section>
    </>
  )
}

function Voci({ voci }: { voci: { a: string; titolo: string; nota: string; mia: boolean }[] }) {
  return (
    <ul className="righe">
      {voci.map((v) => (
        <li key={v.a}>
          <Link className="riga" to={v.a}>
            <span className="riga-testo">
              <strong>{v.titolo}</strong>
              <small>{v.nota}</small>
              {v.mia && <small>È della tua squadra: serve un altro membro</small>}
            </span>
            <Icona nome="avanti" lato={18} />
          </Link>
        </li>
      ))}
      {voci.length === 0 && <li className="riga">Niente da approvare.</li>}
    </ul>
  )
}
