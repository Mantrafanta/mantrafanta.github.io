import { chiama, spiega } from './dati'
import { oggi } from './prestiti'
import { supabase } from './supabase'

export const TIPI_OPERAZIONE = {
  trattative: 'Trattative',
  dichiarazioni: 'Dichiarazioni',
  crediti: 'Crediti',
  euro: 'Euro',
  file: 'File',
  stagione: 'Stagione',
  impostazioni: 'Impostazioni',
  database: 'Database',
}
export type Operazione = {
  id: number
  quando: string
  tipo: keyof typeof TIPI_OPERAZIONE
  titolo: string
  testo: string | null
  prima: string | null
  dopo: string | null
  motivo: string | null
  /** Vuoto per le modifiche fatte direttamente nel database. */
  chi: string | null
  cosa: string | null
  oggetto: number | null
}
/** In giorni, fino a oggi. */
export const PERIODI: Record<string, number> = {
  'Ultima settimana': 7,
  'Ultimo mese': 30,
  'Ultimi 6 mesi': 183,
}
export type Filtri = { squadra: string; tipo: string; persona: string; periodo: string }

export const PAGINA = 50
export const leggiRegistro = (f: Filtri, primaDi?: number, quante = PAGINA) =>
  chiama<Operazione[]>('registro_leggi', {
    p_prima_di: primaDi ?? null,
    p_squadra: f.squadra ? Number(f.squadra) : null,
    p_tipo: f.tipo || null,
    p_persona: f.persona || null,
    p_dal: f.periodo ? giorniFa(PERIODI[f.periodo]!) : null,
    p_quante: quante,
  })
const giorniFa = (n: number) => {
  const d = new Date(oggi())
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

/** Squadre e persone, per i filtri. */
export async function leggiNomi() {
  const [squadre, persone] = await Promise.all([
    supabase.from('squadre').select('id, nome').order('nome'),
    supabase.from('utenti').select('id, nome').order('nome'),
  ])
  const errore = squadre.error ?? persone.error
  if (errore) throw new Error(spiega(errore))
  return {
    squadre: new Map(squadre.data!.map((s) => [String(s.id), s.nome as string])),
    persone: new Map(persone.data!.map((u) => [u.id as string, u.nome as string])),
  }
}

const DOVE: Record<string, string> = {
  trattativa: '/mercato',
  richiesta: '/altro/richieste',
  giocatore: '/rose/giocatore',
  bilancio: '/bilanci',
  cassa: '/altro/cassa',
  regolamento: '/altro/regolamento',
}
/** La pagina che mostra l'operazione, se c'è. */
export const pagina = (o: Operazione) =>
  o.cosa && (o.oggetto ? `${DOVE[o.cosa]}/${o.oggetto}` : DOVE[o.cosa])
