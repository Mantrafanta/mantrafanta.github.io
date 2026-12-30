import { Link, useNavigate } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { Passi } from '../componenti/Passi'
import { StatoMercato } from '../componenti/StatoMercato'
import { Stemma } from '../componenti/Stemma'
import { useAzione, useDati } from '../dati'
import { situazione } from '../sessioni'
import { creaTrattativa, leggiMercato } from '../trattative'

/** Primo passo: scelta l'altra squadra la bozza esiste, e da lì si salva da sola. */
export function NuovaTrattativa() {
  const mia = useUtente().squadra
  const { dati, errore, carica } = useDati(leggiMercato)
  const { attesa, esito, esegui } = useAzione(async () => {})
  const vai = useNavigate()
  return (
    <>
      <Link className="indietro" to="/mercato">
        <Icona nome="indietro" lato={18} /> Mercato
      </Link>
      <Pagina titolo="Nuova trattativa">
        {!mia ? (
          <div className="scheda">Per trattare serve una squadra: la assegna l'admin.</div>
        ) : !dati ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : !situazione(dati.sessioni).aperta ? (
          <StatoMercato sessioni={dati.sessioni} />
        ) : (
          <>
            <Passi passo={1} nome="con chi" />
            <MostraEsito esito={esito} />
            <ul className="righe">
              {[...dati.squadre]
                .filter(([id]) => id !== mia.id)
                .map(([id, nome]) => (
                  <li key={id}>
                    <button
                      className="riga riga-pulsante"
                      disabled={attesa}
                      onClick={() =>
                        void esegui(async () => {
                          const bozza = await creaTrattativa(id)
                          await vai(`/mercato/bozza/${bozza}`, { replace: true })
                          return {}
                        })
                      }
                    >
                      <Stemma id={id} nome={nome} lato={40} />
                      <span className="riga-testo">
                        <strong>{nome}</strong>
                      </span>
                      <Icona nome="avanti" lato={18} />
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
      </Pagina>
    </>
  )
}
