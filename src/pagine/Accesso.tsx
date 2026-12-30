import { useState, type FormEvent } from 'react'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { supabase } from '../supabase'
import { FuoriAccesso } from './FuoriAccesso'

function spiega(codice: string | undefined) {
  if (codice === 'invalid_credentials') return 'Email o password non corrette.'
  if (codice === 'over_request_rate_limit') return 'Troppi tentativi. Riprova tra qualche minuto.'
  return 'Non riesco a collegarmi. Controlla la rete e riprova.'
}

export function Accesso() {
  const [errore, setErrore] = useState<string>()
  const [attesa, setAttesa] = useState(false)

  async function entra(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const dati = new FormData(e.currentTarget)
    setAttesa(true)
    setErrore(undefined)
    const { error } = await supabase.auth.signInWithPassword({
      email: String(dati.get('email')).trim(),
      password: String(dati.get('password')),
    })
    // Se riesce, è la sessione a cambiare pagina.
    if (error) {
      setErrore(spiega(error.code))
      setAttesa(false)
    }
  }

  return (
    <FuoriAccesso titolo="Bentornato">
      <form onSubmit={(e) => void entra(e)}>
        <Campo
          etichetta="Email"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="nome@esempio.it"
          required
        />
        <Campo
          etichetta="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <div role="alert">{errore && <Avviso tono="errore" titolo={errore} />}</div>
        <button className="pulsante largo" disabled={attesa}>
          {attesa ? 'Un momento…' : 'Entra'}
        </button>
      </form>
      <div className="scheda">
        <strong>Password dimenticata?</strong>
        <p>Chiedi un nuovo link all'admin della Lega.</p>
      </div>
    </FuoriAccesso>
  )
}
