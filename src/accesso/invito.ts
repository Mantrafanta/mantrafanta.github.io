import { supabase } from '../supabase'

export type Invito =
  | { stato: 'valido'; nome: string; email: string; squadra: string | null; nuovo: boolean }
  | { stato: 'attivato'; email: string }
  | { stato: 'usato' | 'scaduto' | 'annullato' | 'sconosciuto' | 'password_debole' | 'errore' }

async function chiama(corpo: { codice: string; password?: string }): Promise<Invito> {
  const { data, error } = await supabase.functions.invoke<Invito>('invito', { body: corpo })
  return error || !data ? { stato: 'errore' } : data
}

export const leggiInvito = (codice: string) => chiama({ codice })
export const attivaInvito = (codice: string, password: string) => chiama({ codice, password })
