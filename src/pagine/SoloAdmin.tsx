import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'

type Riservata = {
  titolo: string
  children: ReactNode
  /** Da dove si arriva, se non dalla pagina Gestione. */
  torna?: { a: string; nome: string }
}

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

function Se(p: Riservata & { puo: boolean; chi: string }) {
  const torna = p.puo
    ? (p.torna ?? { a: '/altro/gestione', nome: 'Gestione' })
    : { a: '/altro', nome: 'Altro' }
  return (
    <>
      <Link className="indietro" to={torna.a}>
        <Icona nome="indietro" lato={18} /> {torna.nome}
      </Link>
      <Pagina titolo={p.titolo}>
        {p.puo ? p.children : <div className="scheda">Questa pagina è riservata {p.chi}.</div>}
      </Pagina>
    </>
  )
}
