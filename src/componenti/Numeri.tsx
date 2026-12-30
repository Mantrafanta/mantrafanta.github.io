import { Link } from 'react-router'

/** Pochi numeri importanti, in evidenza sopra il resto. Con un indirizzo si apre il dettaglio. */
export function Numeri({ voci }: { voci: [nome: string, valore: string, a?: string][] }) {
  return (
    <dl className="numeri">
      {voci.map(([nome, valore, a]) => (
        <div key={nome}>
          <dt>{nome}</dt>
          <dd>
            {a ? (
              <Link to={a} aria-label={`${nome}: ${valore}`}>
                {valore}
              </Link>
            ) : (
              valore
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
