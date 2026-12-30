import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

/** I messaggi scritti da noi nel database sono già in italiano; gli altri no. */
export function spiega(errore: { code?: string; message: string }) {
  return errore.code === 'P0001' || errore.message.startsWith('Questa operazione')
    ? errore.message
    : 'Non è andata a buon fine. Controlla la rete e riprova.'
}

/** Chiama una funzione del database. Se non riesce, lancia un errore da mostrare così com'è. */
export async function chiama<T = null>(funzione: string, argomenti?: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(funzione, argomenti)
  if (error) throw new Error(spiega(error))
  return data as T
}

/** Legge i dati all'apertura della pagina; "leggi" va definita fuori dal componente. */
export function useDati<T>(leggi: () => Promise<T>) {
  const [dati, setDati] = useState<T>()
  const [errore, setErrore] = useState<string>()
  const carica = useCallback(
    () =>
      leggi().then(
        (d) => {
          setDati(d)
          setErrore(undefined)
        },
        (e: Error) => setErrore(e.message),
      ),
    [leggi],
  )
  useEffect(() => void carica(), [carica])
  return { dati, errore, carica }
}

export type Esito = { errore?: string; fatto?: string; link?: { codice: string; giorni: number } }

/** Esegue un'azione alla volta, poi rilegge i dati. L'esito si mostra accanto ai pulsanti. */
export function useAzione(ricarica: () => Promise<unknown>) {
  const [attesa, setAttesa] = useState(false)
  const [esito, setEsito] = useState<Esito>({})
  async function esegui(azione: () => Promise<Esito>) {
    setAttesa(true)
    setEsito({})
    try {
      setEsito(await azione())
      await ricarica()
      return true
    } catch (e) {
      setEsito({ errore: (e as Error).message })
      return false
    } finally {
      setAttesa(false)
    }
  }
  return { attesa, esito, esegui }
}
