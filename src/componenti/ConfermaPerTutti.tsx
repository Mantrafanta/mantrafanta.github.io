import { useState } from 'react'
import { useAzione } from '../dati'
import { MostraEsito } from './Esito'

/** Vale per tutta la Lega: si conferma in due tocchi. Se non riesce, rilegge i dati: di solito sono cambiati. */
export function ConfermaPerTutti(p: {
  apri: string
  /** Prima di toccare il pulsante. */
  nota: string
  /** Che cosa comporta, dopo il primo tocco. */
  avvertenza: string
  azione: () => Promise<unknown>
  carica: () => Promise<unknown>
}) {
  const [sicuro, setSicuro] = useState(false)
  const { attesa, esito, esegui } = useAzione(p.carica)
  return (
    <div className="scheda conferma">
      <p>{sicuro ? p.avvertenza : p.nota}</p>
      <MostraEsito esito={esito} />
      <div className="azioni">
        {sicuro ? (
          <button
            key="si"
            className="pulsante"
            disabled={attesa}
            onClick={() =>
              void esegui(async () => {
                await p.azione()
                return {}
              }).then((fatto) => !fatto && void p.carica())
            }
          >
            Sì, conferma per tutti
          </button>
        ) : (
          <button key="chiedi" className="pulsante" onClick={() => setSicuro(true)}>
            {p.apri}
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
