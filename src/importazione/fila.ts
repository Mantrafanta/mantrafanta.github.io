import { TIPI, type Letto } from './riconosci'

/** Un file, o la sua parte, da controllare e confermare. */
export type Passo = { nome: string; impronta: string; letto: Letto }

// Le rose hanno bisogno dei giocatori della lista.
const ORDINE: Letto['tipo'][] = ['lista', 'rose', 'classifica', 'calendario']

/** I file nell'ordine giusto. Se la lista contiene le rose, diventano il passo dopo la lista. */
export function mettiInFila(letti: Passo[]): Passo[] {
  const passi = letti.toSorted(
    (a, b) => ORDINE.indexOf(a.letto.tipo) - ORDINE.indexOf(b.letto.tipo),
  )
  // Il calendario si usa al posto della classifica: insieme non hanno senso.
  const genere = (p: Passo) => (p.letto.tipo === 'calendario' ? 'classifica' : p.letto.tipo)
  passi.forEach((p, i) => {
    const prima = passi.slice(0, i).find((x) => genere(x) === genere(p))
    if (prima)
      throw new Error(
        `${prima.nome} e ${p.nome} servono alla stessa cosa (${TIPI[genere(p)]}): scegline uno solo.`,
      )
  })
  // Il file Rose, se c'è, dice di più: anche i prestiti.
  if (passi.some((p) => p.letto.tipo === 'rose')) return passi
  return passi.flatMap((p) =>
    p.letto.tipo === 'lista' && p.letto.rose ? [p, { ...p, letto: p.letto.rose }] : [p],
  )
}
