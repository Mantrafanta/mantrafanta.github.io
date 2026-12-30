import { createContext, useContext } from 'react'

export type Utente = {
  id: string
  nome: string
  squadra: { id: number; nome: string } | null
  triumvirato: boolean
  admin: boolean
}

export type Sessione =
  | { stato: 'caricamento' }
  | { stato: 'fuori' }
  | { stato: 'errore'; riprova: () => void }
  | { stato: 'senza_accesso' }
  | { stato: 'dentro'; utente: Utente }

export const ContestoSessione = createContext<Sessione>({ stato: 'caricamento' })

/** Rilegge il profilo, per esempio dopo che un ruolo è cambiato. */
export const ContestoAggiorna = createContext<() => Promise<void>>(async () => {})
export const useAggiornaSessione = () => useContext(ContestoAggiorna)

export const useSessione = () => useContext(ContestoSessione)

/** Da usare nelle pagine che si vedono solo dopo l'accesso. */
export function useUtente() {
  const sessione = useSessione()
  if (sessione.stato !== 'dentro') throw new Error('Pagina aperta senza accesso')
  return sessione.utente
}
