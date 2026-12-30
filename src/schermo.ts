import { useSyncExternalStore } from 'react'

// La stessa misura da cui lo stile passa al menu laterale.
const LARGO = '(min-width: 900px)'

function ascolta(avvisa: () => void) {
  const m = window.matchMedia(LARGO)
  m.addEventListener('change', avvisa)
  return () => m.removeEventListener('change', avvisa)
}

/** Vero sul computer, dove gli elenchi diventano tabelle. */
export const useSchermoLargo = () =>
  useSyncExternalStore(ascolta, () => window.matchMedia(LARGO).matches)
