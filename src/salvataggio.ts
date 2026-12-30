import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Salva una bozza poco dopo l'ultima modifica, una richiesta alla volta: l'ultima scritta è quella che resta.
 * "scrivi" non deve cambiare tra una modifica e l'altra.
 */
export function useSalvataggio<T>(valore: T, scrivi: (v: T) => Promise<unknown>) {
  const coda = useRef<Promise<unknown>>(Promise.resolve())
  const salvato = useRef<T>(null)
  const attuale = useRef(valore)
  const [errore, setErrore] = useState<string>()

  const salva = useCallback(() => {
    const lavoro = coda.current.then(async () => {
      const daSalvare = attuale.current
      if (daSalvare === salvato.current) return
      await scrivi(daSalvare)
      salvato.current = daSalvare
      setErrore(undefined)
    })
    coda.current = lavoro.catch((e: Error) => setErrore(e.message))
    return lavoro
  }, [scrivi])

  useEffect(() => {
    attuale.current = valore
    const timer = setTimeout(() => void salva().catch(() => {}), 600)
    return () => clearTimeout(timer)
  }, [valore, salva])
  // Uscendo dalla pagina non si perde l'ultima modifica.
  useEffect(() => () => void salva().catch(() => {}), [salva])
  return { salva, errore }
}
