import type { ReactNode } from 'react'
import { useUtente } from '../accesso/sessione'
import { Pagina } from '../componenti/Pagina'

/** Nasconde la pagina a chi non è admin; i dati li protegge comunque il database. */
export function SoloAdmin({ titolo, children }: { titolo: string; children: ReactNode }) {
  return (
    <Pagina titolo={titolo}>
      {useUtente().admin ? (
        children
      ) : (
        <div className="scheda">Questa pagina è riservata all'admin.</div>
      )}
    </Pagina>
  )
}
