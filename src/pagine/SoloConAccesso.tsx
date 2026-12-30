import { Outlet } from 'react-router'
import { useSessione } from '../accesso/sessione'
import { supabase } from '../supabase'
import { Accesso } from './Accesso'
import { FuoriAccesso } from './FuoriAccesso'

const esci = () => void supabase.auth.signOut({ scope: 'local' })

export function SoloConAccesso() {
  const sessione = useSessione()
  switch (sessione.stato) {
    case 'dentro':
      return <Outlet />
    case 'fuori':
      return <Accesso />
    case 'caricamento':
      return <FuoriAccesso titolo="Un momento…" />
    case 'senza_accesso':
      return (
        <FuoriAccesso titolo="Accesso non attivo">
          <div className="scheda">
            <p>Il tuo accesso è sospeso. Per riattivarlo scrivi all'admin della Lega.</p>
            <button className="pulsante" onClick={esci}>
              Esci
            </button>
          </div>
        </FuoriAccesso>
      )
    case 'errore':
      return (
        <FuoriAccesso titolo="Non riesco a collegarmi">
          <div className="scheda">
            <p>Controlla la rete e riprova. Non devi rifare l'accesso.</p>
            <button className="pulsante" onClick={sessione.riprova}>
              Riprova
            </button>
          </div>
        </FuoriAccesso>
      )
  }
}
