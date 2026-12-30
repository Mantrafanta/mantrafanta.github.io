import { chiama, spiega } from './dati'
import { oggi } from './prestiti'
import { supabase } from './supabase'

/** Le date dell'asta e delle dichiarazioni di una stagione. */
export type Calendario = {
  anno: number
  nome: string
  stato: 'preparazione' | 'in_corso' | 'chiusa'
  asta_il: string | null
  /** Fino a quando si inviano le dichiarazioni 8+3; vuoto se non sono aperte. */
  dichiarazioni_al: string | null
  /** Ultimo giorno per i contratti nuovi, dopo l'asta. */
  contratti_al: string | null
  /** Da quando si scelgono le clausole rescissorie, dopo il mercato di gennaio. */
  clausole_dal: string | null
  /** Chi ha vinto l'ultima Coppa e ha uno slot U21 in più. */
  coppa: number | null
}

/** Dalla stagione più vecchia, senza quelle chiuse. */
export async function leggiCalendario(): Promise<Calendario[]> {
  const { data, error } = await supabase
    .from('stagioni')
    .select('anno, nome, stato, asta_il, dichiarazioni_al, contratti_al, clausole_dal, coppa')
    .order('anno')
    .overrideTypes<Calendario[], { merge: false }>()
  if (error) throw new Error(spiega(error))
  return data.filter((s) => s.stato !== 'chiusa')
}

/** "dichiarazioni_al" è un'ora italiana, come la scrive il modulo: 2027-08-28T12:00. */
export const salvaCalendario = (c: Omit<Calendario, 'nome' | 'stato'>) =>
  chiama('stagione_calendario', {
    p_stagione: c.anno,
    p_asta_il: c.asta_il,
    p_dichiarazioni_al: c.dichiarazioni_al,
    p_contratti_al: c.contratti_al,
    p_coppa: c.coppa,
    p_clausole_dal: c.clausole_dal,
  })

const locale = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Rome',
  dateStyle: 'short',
  timeStyle: 'short',
})
/** Un momento come lo vuole un campo data e ora, nell'ora italiana. */
export const perCampo = (momento: string) => locale.format(new Date(momento)).replace(' ', 'T')

/** La stagione per cui oggi si può inviare la dichiarazione 8+3. */
export const dichiarazioniAperte = (c: Calendario[], adesso = new Date()) =>
  c.find((s) => s.dichiarazioni_al && new Date(s.dichiarazioni_al) > adesso)

/** La stagione per cui oggi si possono dichiarare contratti nuovi. */
export const contrattiAperti = (c: Calendario[], giorno = oggi()) =>
  c.find((s) => s.asta_il && s.contratti_al && s.asta_il <= giorno && giorno <= s.contratti_al)
