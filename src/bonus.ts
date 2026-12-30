import { chiama, spiega } from './dati'
import { supabase } from './supabase'

/** Le voci che si inseriscono a mano. L'importo sta nei parametri; la rettifica non ne ha uno fisso. */
export const VOCI = {
  coppa_fase_finale: {
    nome: 'Fase finale della Coppa MantraFanta',
    parametro: 'coppa_fase_finale',
  },
  coppa_vittoria: { nome: 'Vittoria della Coppa MantraFanta', parametro: 'coppa_vittoria' },
  ulmi_girone: { nome: 'Passaggio del girone ULMI', parametro: 'ulmi_girone' },
  ulmi_vittoria: { nome: 'Vittoria di una finale ULMI', parametro: 'ulmi_vittoria' },
  ulmi_formazione: { nome: 'Formazione ULMI non inserita', parametro: 'ulmi_formazione_multa' },
  uscita_gruppo: { nome: 'Uscita dal gruppo WhatsApp', parametro: 'uscita_gruppo_multa' },
  rettifica: { nome: 'Rettifica', parametro: null },
} as const
export type Voce = keyof typeof VOCI
export const eMulta = (v: Voce) => v === 'ulmi_formazione' || v === 'uscita_gruppo'

export type Movimento = {
  id: number
  squadra: number
  data: string
  causale: string
  voce: Voce | null
  descrizione: string
  importo: number
  operazione: string | null
  corregge: number | null
  autore: string | null
}
export type DatiBonus = {
  stagione: { anno: number; nome: string }
  squadre: { id: number; nome: string }[]
  /** Quanti crediti vale ogni voce, senza segno. */
  importi: Partial<Record<Voce, number>>
  /** Dal più recente. */
  movimenti: Movimento[]
}

const CAUSALI = ['coppa', 'ulmi', 'multa', 'rettifica']

export async function leggiBonus(): Promise<DatiBonus> {
  const { data: stagione, error } = await supabase
    .from('stagioni')
    .select('anno, nome')
    .eq('stato', 'in_corso')
    .single()
  if (error) throw new Error(spiega(error))
  const [squadre, parametri, movimenti] = await Promise.all([
    supabase.from('squadre').select('id, nome').order('nome'),
    supabase.from('parametri').select('chiave, valore').eq('stagione', stagione.anno),
    supabase
      .from('movimenti')
      .select(
        'id, squadra, data, causale, voce, descrizione, importo, operazione, corregge, utenti(nome)',
      )
      .eq('stagione', stagione.anno)
      .in('causale', CAUSALI)
      .order('data', { ascending: false })
      .order('id', { ascending: false })
      .overrideTypes<
        (Omit<Movimento, 'autore'> & { utenti: { nome: string } | null })[],
        { merge: false }
      >(),
  ])
  const errore = squadre.error ?? parametri.error ?? movimenti.error
  if (errore) throw new Error(spiega(errore))
  const valori = new Map(parametri.data!.map((p) => [p.chiave as string, p.valore as number]))
  return {
    stagione: stagione as DatiBonus['stagione'],
    squadre: squadre.data!,
    importi: Object.fromEntries(
      Object.entries(VOCI).map(([v, { parametro }]) => [v, parametro && valori.get(parametro)]),
    ),
    movimenti: movimenti.data!.map(({ utenti, ...m }) => ({ ...m, autore: utenti?.nome ?? null })),
  }
}

/** Le volte in cui una squadra ha già avuto questa voce, senza quelle corrette. */
export function giaAssegnate(movimenti: Movimento[], voce: Voce, squadra: number) {
  const corretti = new Set(movimenti.map((m) => m.corregge))
  return movimenti.filter(
    (m) =>
      m.squadra === squadra &&
      m.corregge === null &&
      !corretti.has(m.id) &&
      // I movimenti di prima di questa pagina non hanno la voce: si riconoscono dalla descrizione.
      (m.voce ? m.voce === voce : m.descrizione === VOCI[voce].nome),
  )
}

/** I crediti che una voce sposta per una squadra. L'uscita dal gruppo raddoppia ogni volta. */
export function crediti(d: DatiBonus, voce: Exclude<Voce, 'rettifica'>, squadra: number) {
  const base = d.importi[voce] ?? 0
  if (voce !== 'uscita_gruppo') return eMulta(voce) ? -base : base
  return -base * 2 ** giaAssegnate(d.movimenti, voce, squadra).filter((m) => m.voce).length
}

export const inserisci = (b: {
  voce: Voce
  squadre: number[]
  importo: number | null
  data: string
  motivo: string
}) =>
  chiama('bonus_inserisci', {
    p_voce: b.voce,
    p_squadre: b.squadre,
    p_importo: b.importo,
    p_data: b.data,
    p_motivo: b.motivo,
  })
export const correggi = (movimento: number, motivo: string) =>
  chiama('movimento_correggi', { p_movimento: movimento, p_motivo: motivo })
