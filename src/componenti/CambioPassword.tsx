import { useState, type FormEvent } from 'react'
import { supabase } from '../supabase'
import { Avviso } from './Avviso'
import { Campo } from './Campo'

const MINIMO = 8

export function CambioPassword() {
  const [esito, setEsito] = useState<{ errore?: string; fatto?: true }>({})
  const [attesa, setAttesa] = useState(false)

  async function cambia(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const modulo = e.currentTarget
    const dati = new FormData(modulo)
    const password = String(dati.get('password'))
    if (password.length < MINIMO) return setEsito({ errore: `Servono almeno ${MINIMO} caratteri.` })
    if (password !== dati.get('ripeti'))
      return setEsito({ errore: 'Le due password non sono uguali.' })
    setAttesa(true)
    const { error } = await supabase.auth.updateUser({ password })
    setAttesa(false)
    if (!error) {
      modulo.reset()
      return setEsito({ fatto: true })
    }
    setEsito({ errore: SPIEGA[error.code ?? ''] ?? 'Non è andata a buon fine. Riprova.' })
  }

  return (
    <details>
      <summary className="riga">
        <span className="riga-testo">
          <strong>Cambia la password</strong>
        </span>
      </summary>
      <form className="dettaglio" onSubmit={(e) => void cambia(e)}>
        <Campo
          etichetta="Password nuova"
          name="password"
          type="password"
          autoComplete="new-password"
          nota={`Almeno ${MINIMO} caratteri`}
          required
        />
        <Campo
          etichetta="Ripeti la password nuova"
          name="ripeti"
          type="password"
          autoComplete="new-password"
          required
        />
        <div role="status">
          {esito.errore && <Avviso tono="errore" titolo={esito.errore} />}
          {esito.fatto && <Avviso tono="ok" titolo="Password cambiata" />}
        </div>
        <button className="pulsante" disabled={attesa}>
          Cambia la password
        </button>
      </form>
    </details>
  )
}

const SPIEGA: Record<string, string> = {
  same_password: 'È la password che usi già.',
  weak_password: 'Questa password è troppo facile: provane una diversa.',
  reauthentication_needed: 'Per sicurezza esci, rientra e riprova.',
}
