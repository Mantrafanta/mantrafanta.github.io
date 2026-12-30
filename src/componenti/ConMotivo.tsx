import { useState, type FormEvent } from 'react'
import { useAzione, type Esito } from '../dati'
import { Campo } from './Campo'
import { MostraEsito } from './Esito'

/** Un'azione da non fare per sbaglio: prima si apre, poi si scrive il motivo, poi si conferma. */
export function ConMotivo(p: {
  apri: string
  conferma: string
  domanda: string
  nota: string
  azione: (motivo: string) => Promise<unknown>
  carica: () => Promise<unknown>
}) {
  const [aperto, setAperto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const { attesa, esito, esegui } = useAzione(p.carica)
  if (!aperto) {
    return (
      <div className="azioni conferma">
        <button className="pulsante secondario" onClick={() => setAperto(true)}>
          {p.apri}
        </button>
      </div>
    )
  }
  return (
    <form
      className="scheda conferma"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void esegui(async (): Promise<Esito> => {
          await p.azione(motivo)
          return {}
        }).then((fatto) => {
          if (fatto) {
            setAperto(false)
            setMotivo('')
          }
        })
      }}
    >
      <Campo
        etichetta={p.domanda}
        nota={p.nota}
        required
        pattern=".*\S.*"
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
      />
      <MostraEsito esito={esito} />
      <div className="azioni">
        <button className="pulsante" disabled={attesa}>
          {p.conferma}
        </button>
        <button type="button" className="pulsante secondario" onClick={() => setAperto(false)}>
          Lascia com’è
        </button>
      </div>
    </form>
  )
}
