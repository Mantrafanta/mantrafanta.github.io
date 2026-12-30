import { useState, type ReactNode } from 'react'

export type Colonna<T> = {
  nome: string
  /** Serve per ordinare e per il file da scaricare. */
  valore: (riga: T) => string | number | null
  mostra?: (riga: T) => ReactNode
}

/** Tabella per il computer: si ordina toccando il nome di una colonna. I vuoti restano in fondo. */
export function Tabella<T>(p: {
  titolo: string
  colonne: Colonna<T>[]
  righe: T[]
  chiave: (riga: T) => number
}) {
  const [ordine, setOrdine] = useState<{ colonna: number; verso: 1 | -1 }>()
  const numerica = p.colonne.map((c) => p.righe.some((r) => typeof c.valore(r) === 'number'))
  const colonna = ordine && p.colonne[ordine.colonna]
  const righe = colonna
    ? p.righe.toSorted((a, b) => confronta(colonna.valore(a), colonna.valore(b), ordine.verso))
    : p.righe
  return (
    <div className="tabella">
      <table aria-label={p.titolo}>
        <thead>
          <tr>
            {p.colonne.map((c, i) => (
              <th
                key={c.nome}
                scope="col"
                className={numerica[i] ? 'numero' : undefined}
                aria-sort={
                  ordine?.colonna !== i
                    ? undefined
                    : ordine.verso === 1
                      ? 'ascending'
                      : 'descending'
                }
              >
                <button
                  onClick={() =>
                    setOrdine((o) =>
                      o?.colonna === i
                        ? { colonna: i, verso: o.verso === 1 ? -1 : 1 }
                        : // Di un numero interessa prima il più grande.
                          { colonna: i, verso: numerica[i] ? -1 : 1 },
                    )
                  }
                >
                  {c.nome}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {righe.map((r) => (
            <tr key={p.chiave(r)}>
              {p.colonne.map((c, i) => (
                <td key={c.nome} className={numerica[i] ? 'numero' : undefined}>
                  {c.mostra ? c.mostra(r) : c.valore(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function confronta(a: string | number | null, b: string | number | null, verso: 1 | -1) {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
  return (
    verso *
    (typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a).localeCompare(String(b), 'it'))
  )
}

/** Scarica le stesse colonne in un file che Excel in italiano apre da solo. */
export function scaricaTabella<T>(nome: string, colonne: Colonna<T>[], righe: T[]) {
  // Un testo che comincia come una formula, per esempio "+20 cr", resterebbe illeggibile in Excel.
  const testuale = (v: string | number | null) =>
    typeof v === 'string' && /^[=+\-@]/.test(v) ? ` ${v}` : String(v ?? '')
  const cella = (v: string | number | null) => `"${testuale(v).replaceAll('"', '""')}"`
  const testo = [
    colonne.map((c) => cella(c.nome)),
    ...righe.map((r) => colonne.map((c) => cella(c.valore(r)))),
  ]
    .map((r) => r.join(';'))
    .join('\r\n')
  const indirizzo = URL.createObjectURL(new Blob(['\ufeff', testo], { type: 'text/csv' }))
  const link = document.createElement('a')
  link.href = indirizzo
  link.download = `${nome}.csv`
  link.click()
  URL.revokeObjectURL(indirizzo)
}
