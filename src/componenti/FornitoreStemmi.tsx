import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { ContestoStemmi, leggiStemmi, type Stemmi } from '../stemmi'

const NESSUNO: Stemmi = new Map()

/** Se gli stemmi non arrivano restano quelli disegnati: non è un errore da mostrare. */
export function FornitoreStemmi({ children }: { children: ReactNode }) {
  const [stemmi, setStemmi] = useState(NESSUNO)
  const ricarica = useCallback(() => leggiStemmi().then(setStemmi, () => {}), [])
  useEffect(() => void ricarica(), [ricarica])
  return <ContestoStemmi value={{ stemmi, ricarica }}>{children}</ContestoStemmi>
}
