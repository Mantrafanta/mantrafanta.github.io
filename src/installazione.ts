import { useSyncExternalStore } from 'react'

type RichiestaInstallazione = Event & { prompt: () => Promise<unknown> }

let richiesta: RichiestaInstallazione | null = null
const ascoltatori = new Set<() => void>()

function imposta(nuova: RichiestaInstallazione | null) {
  richiesta = nuova
  ascoltatori.forEach((f) => f())
}

// Android e Chrome offrono l'installazione una volta sola, spesso prima che si apra Altro:
// la richiesta si conserva qui appena parte l'app.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  imposta(e as RichiestaInstallazione)
})
window.addEventListener('appinstalled', () => imposta(null))

export function useInstallazione() {
  const disponibile = useSyncExternalStore(
    (f) => {
      ascoltatori.add(f)
      return () => ascoltatori.delete(f)
    },
    () => richiesta !== null,
  )
  return {
    disponibile,
    installa: () => {
      void richiesta?.prompt()
      imposta(null)
    },
  }
}

export function giaInstallata() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}
