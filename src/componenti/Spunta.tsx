import type { ReactNode } from 'react'

/** Una casella con il suo testo, tutta da toccare. */
export function Spunta(p: {
  titolo: string
  nota?: ReactNode
  scelta: boolean
  cambia: (scelta: boolean) => void
}) {
  return (
    <label className="spunta">
      <input type="checkbox" checked={p.scelta} onChange={(e) => p.cambia(e.target.checked)} />
      <span className="riga-testo">
        <strong>{p.titolo}</strong>
        {p.nota && <small>{p.nota}</small>}
      </span>
    </label>
  )
}
