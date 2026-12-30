export const TEMI = { auto: 'Automatico', chiaro: 'Chiaro', scuro: 'Scuro' }
export type Tema = keyof typeof TEMI

const CHIAVE = 'tema'
const SFONDI = { chiaro: '#f2f5f1', scuro: '#0d1411' }

export function leggiTema(): Tema {
  try {
    const t = localStorage.getItem(CHIAVE)
    return t === 'chiaro' || t === 'scuro' ? t : 'auto'
  } catch {
    // La memoria del browser può essere bloccata: vale il tema del telefono.
    return 'auto'
  }
}

/** Vale solo su questo dispositivo. */
export function scegliTema(tema: Tema) {
  try {
    if (tema === 'auto') localStorage.removeItem(CHIAVE)
    else localStorage.setItem(CHIAVE, tema)
  } catch {
    // Resta fino alla chiusura dell'app.
  }
  applicaTema(tema)
}

export function applicaTema(tema = leggiTema()) {
  if (tema === 'auto') delete document.documentElement.dataset.tema
  else document.documentElement.dataset.tema = tema
  // Anche la barra di stato del telefono segue la scelta.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const suo = meta.getAttribute('media')?.includes('dark') ? 'scuro' : 'chiaro'
    meta.content = SFONDI[tema === 'auto' ? suo : tema]
  }
}
