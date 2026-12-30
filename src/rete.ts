import { useSyncExternalStore } from 'react'

function ascolta(avvisa: () => void) {
  window.addEventListener('online', avvisa)
  window.addEventListener('offline', avvisa)
  return () => {
    window.removeEventListener('online', avvisa)
    window.removeEventListener('offline', avvisa)
  }
}

export function useInRete() {
  return useSyncExternalStore(ascolta, () => navigator.onLine)
}
