import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { attivaInvito, leggiInvito, type Invito } from '../accesso/invito'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { supabase } from '../supabase'
import { FuoriAccesso } from './FuoriAccesso'

const MINIMO = 8

const RIFIUTI: Partial<Record<Invito['stato'], [string, string]>> = {
  usato: ['Link già usato', 'Questo link è già servito una volta. Entra con la tua password.'],
  scaduto: ['Link scaduto', "Chiedi all'admin della Lega un link nuovo."],
  annullato: [
    'Link sostituito',
    "Ne esiste uno più recente: cercalo tra i messaggi o chiedilo all'admin.",
  ],
  sconosciuto: [
    'Link non valido',
    "Controlla di averlo aperto per intero, oppure chiedi all'admin un link nuovo.",
  ],
}

export function PrimoAccesso() {
  const { codice = '' } = useParams()
  const [invito, setInvito] = useState<Invito>()
  const [tentativo, setTentativo] = useState(0)

  useEffect(() => {
    let attuale = true
    void leggiInvito(codice).then((i) => attuale && setInvito(i))
    return () => {
      attuale = false
    }
  }, [codice, tentativo])

  if (!invito) return <FuoriAccesso titolo="Un momento…" />
  if (invito.stato === 'valido') {
    return <SceltaPassword codice={codice} invito={invito} rifiuta={setInvito} />
  }
  const rifiuto = RIFIUTI[invito.stato]
  if (rifiuto) {
    return (
      <FuoriAccesso titolo={rifiuto[0]}>
        <div className="scheda">
          <p>{rifiuto[1]}</p>
          <Link to="/">Vai all'accesso</Link>
        </div>
      </FuoriAccesso>
    )
  }
  return (
    <FuoriAccesso titolo="Non riesco a collegarmi">
      <div className="scheda">
        <p>Controlla la rete e riprova. Il link resta valido.</p>
        <button
          className="pulsante"
          onClick={() => {
            setInvito(undefined)
            setTentativo((n) => n + 1)
          }}
        >
          Riprova
        </button>
      </div>
    </FuoriAccesso>
  )
}

function SceltaPassword(p: {
  codice: string
  invito: Extract<Invito, { stato: 'valido' }>
  rifiuta: (i: Invito) => void
}) {
  const { invito } = p
  const vai = useNavigate()
  const [errore, setErrore] = useState<string>()
  const [attesa, setAttesa] = useState(false)

  async function attiva(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const dati = new FormData(e.currentTarget)
    const password = String(dati.get('password'))
    if (password.length < MINIMO) return setErrore(`Servono almeno ${MINIMO} caratteri.`)
    if (password !== dati.get('ripeti')) return setErrore('Le due password non sono uguali.')

    setAttesa(true)
    setErrore(undefined)
    const esito = await attivaInvito(p.codice, password)
    if (esito.stato === 'attivato') {
      await supabase.auth.signInWithPassword({ email: esito.email, password })
      void vai('/', { replace: true })
      return
    }
    setAttesa(false)
    if (esito.stato === 'password_debole') {
      setErrore('Questa password non va bene: provane una diversa, tra 8 e 72 caratteri.')
    } else if (esito.stato === 'errore') {
      setErrore('Non è andata a buon fine. Riprova: il link resta valido.')
    } else p.rifiuta(esito)
  }

  return (
    <FuoriAccesso titolo={`Ciao, ${invito.nome}`}>
      {invito.squadra && (
        <div className="scheda">
          <strong>{invito.squadra}</strong>
          <p>{invito.nuovo ? 'La squadra che gestirai' : 'La tua squadra'}</p>
        </div>
      )}
      <form onSubmit={(e) => void attiva(e)}>
        <Campo
          etichetta="La tua email per entrare"
          name="email"
          type="email"
          autoComplete="username"
          value={invito.email}
          readOnly
        />
        <Campo
          etichetta={invito.nuovo ? 'Scegli una password' : 'Scegli una password nuova'}
          name="password"
          type="password"
          autoComplete="new-password"
          nota={`Almeno ${MINIMO} caratteri`}
          required
        />
        <Campo
          etichetta="Ripeti la password"
          name="ripeti"
          type="password"
          autoComplete="new-password"
          required
        />
        <div role="alert">{errore && <Avviso tono="errore" titolo={errore} />}</div>
        <button className="pulsante largo" disabled={attesa}>
          {attesa ? 'Un momento…' : invito.nuovo ? "Attiva l'account" : 'Cambia la password'}
        </button>
      </form>
      <p className="nota">Il link vale una sola volta.</p>
    </FuoriAccesso>
  )
}
