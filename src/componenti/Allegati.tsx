import { useRef, useState } from 'react'
import { useUtente } from '../accesso/sessione'
import {
  aggiungiAllegato,
  apriAllegato,
  eliminaAllegato,
  MASSIMO,
  type Allegato,
} from '../allegati'
import { useAzione } from '../dati'
import { dataOra } from '../formato'
import { MostraEsito } from './Esito'

type Props = {
  trattativa: number
  allegati: Allegato[]
  /** Vero per le due squadre e il Triumvirato. */
  aggiunge: boolean
  carica: () => Promise<unknown>
}

/** Gli screenshot che provano l'accordo. L'immagine si scarica solo quando si apre. */
export function Allegati({ trattativa, allegati, aggiunge, carica }: Props) {
  const campo = useRef<HTMLInputElement>(null)
  const { attesa, esito, esegui } = useAzione(carica)
  if (allegati.length === 0 && !aggiunge) return null
  return (
    <section>
      <h2>Allegati</h2>
      <ul className="righe">
        {allegati.map((a, i) => (
          <Voce key={a.id} allegato={a} numero={i + 1} carica={carica} />
        ))}
        {allegati.length === 0 && (
          <li className="riga">Nessuno. Si può aggiungere lo screenshot di WhatsApp.</li>
        )}
      </ul>
      {aggiunge && allegati.length < MASSIMO && (
        <div className="azioni conferma">
          <input
            ref={campo}
            type="file"
            accept="image/*"
            aria-label="Immagine da allegare"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file)
                void esegui(async () => {
                  await aggiungiAllegato(trattativa, file)
                  return {}
                })
            }}
          />
          <button
            className="pulsante secondario"
            disabled={attesa}
            onClick={() => campo.current?.click()}
          >
            {attesa ? 'Un momento…' : 'Aggiungi un’immagine'}
          </button>
        </div>
      )}
      <MostraEsito esito={esito} />
    </section>
  )
}

function Voce(p: { allegato: Allegato; numero: number; carica: () => Promise<unknown> }) {
  const { id, autore, chi, quando } = p.allegato
  const { id: io, triumvirato } = useUtente()
  const [immagine, setImmagine] = useState<string>()
  const [sicuro, setSicuro] = useState(false)
  const { attesa, esito, esegui } = useAzione(async () => {})
  const nome = `Immagine ${p.numero}`
  return (
    <li>
      <div className="riga">
        <span className="riga-testo">
          <strong>{nome}</strong>
          <small>
            {chi}, {dataOra(quando)}
          </small>
        </span>
        <button
          className="pulsante secondario"
          disabled={attesa}
          aria-expanded={!!immagine}
          aria-label={`${immagine ? 'Chiudi' : 'Apri'} ${nome.toLowerCase()}`}
          onClick={() =>
            immagine
              ? setImmagine(undefined)
              : void esegui(async () => {
                  setImmagine(await apriAllegato(id))
                  return {}
                })
          }
        >
          {immagine ? 'Chiudi' : 'Apri'}
        </button>
      </div>
      <MostraEsito esito={esito} />
      {immagine && (
        <div className="allegato">
          <img src={immagine} alt={`${nome}, allegata da ${chi}`} />
          {(autore === io || triumvirato) &&
            (sicuro ? (
              <div className="azioni">
                <button
                  className="pulsante"
                  disabled={attesa}
                  onClick={() =>
                    void esegui(async () => {
                      await eliminaAllegato(id)
                      await p.carica()
                      return {}
                    })
                  }
                >
                  Sì, elimina
                </button>
                <button className="pulsante secondario" onClick={() => setSicuro(false)}>
                  No, lasciala
                </button>
              </div>
            ) : (
              <button className="pulsante secondario" onClick={() => setSicuro(true)}>
                Elimina
              </button>
            ))}
        </div>
      )}
    </li>
  )
}
