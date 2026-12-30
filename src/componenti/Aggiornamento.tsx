import { useRegisterSW } from 'virtual:pwa-register/react'

/** L'app non si ricarica da sola: chi sta compilando qualcosa non deve perderlo. */
export function Aggiornamento() {
  const {
    needRefresh: [pronto],
    updateServiceWorker,
  } = useRegisterSW()
  return (
    <div role="status">
      {pronto && (
        <div className="aggiornamento">
          <span>C'è una nuova versione.</span>
          <button className="pulsante" onClick={() => void updateServiceWorker(true)}>
            Aggiorna
          </button>
        </div>
      )}
    </div>
  )
}
