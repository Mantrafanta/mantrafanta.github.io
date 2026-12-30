import type { CSSProperties } from 'react'
import { Link } from 'react-router'

export type Numero = {
  nome: string
  valore: string
  /** Con un indirizzo si apre il dettaglio. */
  a?: string
  /** Da 0 a 1: quanto è pieno, per i numeri con un massimo. */
  parte?: number
  tono?: 'ok' | 'errore'
}

/** Pochi numeri importanti, in evidenza sopra il resto. */
export function Numeri({ voci }: { voci: (Numero | [nome: string, valore: string])[] }) {
  return (
    <dl className="numeri">
      {voci
        .map((v): Numero => (Array.isArray(v) ? { nome: v[0], valore: v[1] } : v))
        .map(({ nome, valore, a, parte, tono }) => (
          <div key={nome} className={tono && `tono-${tono}`}>
            <dt>{nome}</dt>
            <dd>
              {a ? (
                <Link to={a} aria-label={`${nome}: ${valore}`}>
                  {valore}
                </Link>
              ) : (
                valore
              )}
              {parte !== undefined && (
                <span
                  className="misura"
                  style={{ '--parte': Math.min(parte, 1) } as CSSProperties}
                />
              )}
            </dd>
          </div>
        ))}
    </dl>
  )
}
