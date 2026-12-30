import { supabase } from '../supabase'

export type Accesso = {
  nome: string
  email: string
  squadra: number | null
  triumvirato: boolean
  admin: boolean
}
export type UtenteGestito = Accesso & {
  id: string
  sospeso: boolean
  ultimo_accesso: string | null
}
export type InvitoAperto = Accesso & { id: number; scade_il: string; scaduto: boolean }
export type Squadra = { id: number; nome: string }
export type Accessi = { utenti: UtenteGestito[]; inviti: InvitoAperto[]; squadre: Squadra[] }

/** I messaggi scritti da noi nel database sono già in italiano; gli altri no. */
function spiega(errore: { code?: string; message: string }) {
  return errore.code === 'P0001' || errore.message.startsWith('Questa operazione')
    ? errore.message
    : 'Non è andata a buon fine. Controlla la rete e riprova.'
}

async function chiama<T>(funzione: string, argomenti?: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(funzione, argomenti)
  if (error) throw new Error(spiega(error))
  return data as T
}

export async function leggiAccessi(): Promise<Accessi> {
  const [accessi, squadre] = await Promise.all([
    chiama<Omit<Accessi, 'squadre'>>('accessi_elenco'),
    supabase.from('squadre').select('id, nome').order('nome'),
  ])
  if (squadre.error) throw new Error(spiega(squadre.error))
  return { ...accessi, squadre: squadre.data }
}

export const creaInvito = (a: Accesso) =>
  chiama<string>('invito_crea', {
    p_nome: a.nome,
    p_email: a.email,
    p_squadra: a.squadra,
    p_triumvirato: a.triumvirato,
    p_admin: a.admin,
  })
export const rinnovaInvito = (id: number) => chiama<string>('invito_rinnova', { p_invito: id })
export const annullaInvito = (id: number) => chiama<null>('invito_annulla', { p_invito: id })
export const creaLinkPassword = (id: string) =>
  chiama<string>('utente_link_password', { p_utente: id })
export const modificaUtente = (u: Omit<UtenteGestito, 'email' | 'ultimo_accesso'>) =>
  chiama<null>('utente_modifica', {
    p_utente: u.id,
    p_nome: u.nome,
    p_squadra: u.squadra,
    p_triumvirato: u.triumvirato,
    p_admin: u.admin,
    p_sospeso: u.sospeso,
  })

export const indirizzoInvito = (codice: string) =>
  `${location.origin}${location.pathname}#/invito/${codice}`
