import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../supabase'
import { ContestoSessione, type Sessione, type Utente } from './sessione'

type Esito = { per: string; sessione: Sessione }

export function FornitoreSessione({ children }: { children: ReactNode }) {
  // undefined: non si sa ancora; null: nessuno ha fatto l'accesso.
  const [id, setId] = useState<string | null>()
  const [tentativo, setTentativo] = useState(0)
  const [esito, setEsito] = useState<Esito>()

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_evento, sessione) => {
      setId(sessione?.user.id ?? null)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const chiave = `${id}/${tentativo}`
  useEffect(() => {
    if (!id) return
    let attuale = true
    void leggiUtente(id).then((s) => {
      if (!attuale) return
      setEsito({
        per: chiave,
        sessione: s ?? { stato: 'errore', riprova: () => setTentativo((n) => n + 1) },
      })
    })
    return () => {
      attuale = false
    }
  }, [id, chiave])

  let sessione: Sessione = { stato: 'caricamento' }
  if (id === null) sessione = { stato: 'fuori' }
  else if (esito?.per === chiave) sessione = esito.sessione

  return <ContestoSessione value={sessione}>{children}</ContestoSessione>
}

async function leggiUtente(id: string): Promise<Sessione | null> {
  const { data, error } = await supabase
    .from('utenti')
    .select('id, nome, triumvirato, admin, squadra:squadre(id, nome)')
    .eq('id', id)
    .maybeSingle()
    .overrideTypes<Utente, { merge: false }>()
  if (error) return null
  // Chi è sospeso o non è stato invitato non vede nemmeno se stesso.
  return data ? { stato: 'dentro', utente: data } : { stato: 'senza_accesso' }
}
