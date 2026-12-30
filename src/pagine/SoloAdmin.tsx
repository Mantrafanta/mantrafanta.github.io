import type { ReactNode } from 'react'
import { useUtente } from '../accesso/sessione'
import { Pagina } from '../componenti/Pagina'

type Riservata = { titolo: string; children: ReactNode }

/** Nascondono la pagina a chi non ha il ruolo; i dati li protegge comunque il database. */
export function SoloAdmin(p: Riservata) {
  return <Se {...p} puo={useUtente().admin} chi="all'admin" />
}
export function SoloTriumvirato(p: Riservata) {
  return <Se {...p} puo={useUtente().triumvirato} chi="al Triumvirato" />
}
/** Per ciò che riguarda entrambi: ognuno poi agisce secondo il suo ruolo. */
export function SoloGestione(p: Riservata) {
  const { admin, triumvirato } = useUtente()
  return <Se {...p} puo={admin || triumvirato} chi="a Triumvirato e admin" />
}

function Se({ titolo, children, puo, chi }: Riservata & { puo: boolean; chi: string }) {
  return (
    <Pagina titolo={titolo}>
      {puo ? children : <div className="scheda">Questa pagina è riservata {chi}.</div>}
    </Pagina>
  )
}
