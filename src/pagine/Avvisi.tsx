import { Link } from 'react-router'
import { leggiAvvisi } from '../avvisi'
import { ElencoAvvisi } from '../componenti/ElencoAvvisi'
import { StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { RiepilogoWhatsApp } from '../componenti/RiepilogoWhatsApp'
import { useDati } from '../dati'

export function Avvisi() {
  const { dati, errore, carica } = useDati(leggiAvvisi)
  const fare = dati?.filter((a) => a.genere === 'fare') ?? []
  const informazioni = dati?.filter((a) => a.genere === 'info') ?? []
  return (
    <>
      <Link className="indietro" to="/">
        <Icona nome="indietro" lato={18} /> Home
      </Link>
      <Pagina titolo="Avvisi">
        {!dati ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : (
          <div className="colonne">
            <section>
              <h2>Da fare</h2>
              {fare.length > 0 ? (
                <>
                  <ElencoAvvisi avvisi={fare} />
                  <p className="nota">Un avviso sparisce da solo quando la cosa è fatta.</p>
                </>
              ) : (
                <div className="scheda">Non hai niente da fare.</div>
              )}
            </section>
            <section>
              <h2>Informazioni</h2>
              {informazioni.length > 0 ? (
                <ElencoAvvisi avvisi={informazioni} />
              ) : (
                <div className="scheda">Nessuna novità per la tua squadra.</div>
              )}
            </section>
          </div>
        )}
        <RiepilogoWhatsApp />
      </Pagina>
    </>
  )
}
