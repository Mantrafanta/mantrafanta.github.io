import { chiama, spiega } from '../dati'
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
export const annullaInvito = (id: number) => chiama('invito_annulla', { p_invito: id })
export const creaLinkPassword = (id: string) =>
  chiama<string>('utente_link_password', { p_utente: id })
export const modificaUtente = (u: Omit<UtenteGestito, 'email' | 'ultimo_accesso'>) =>
  chiama('utente_modifica', {
    p_utente: u.id,
    p_nome: u.nome,
    p_squadra: u.squadra,
    p_triumvirato: u.triumvirato,
    p_admin: u.admin,
    p_sospeso: u.sospeso,
  })

export const indirizzoInvito = (codice: string) =>
  `${location.origin}${location.pathname}#/invito/${codice}`
