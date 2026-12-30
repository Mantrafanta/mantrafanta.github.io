import { chiama, spiega } from './dati'
import { supabase } from './supabase'

export const TIPI = { versamento: 'Versamento', rimborso: 'Rimborso', premio: 'Premio pagato' }
export type Tipo = keyof typeof TIPI

/** Tutti gli importi sono in centesimi e dal punto di vista della squadra: negativo se deve pagare. */
export type Conto = {
  stagione: number
  squadra: number
  voce: 'aste' | 'ulmi' | 'pareggi' | 'sconfitte' | 'premio'
  /** Quante volte; per il premio, la posizione. */
  quanti: number
  importo: number
}
export type Pagamento = {
  id: number
  stagione: number
  squadra: number
  data: string
  tipo: Tipo
  importo: number
  nota: string | null
  corregge: number | null
  autore: string
}
export type DatiCassa = {
  stagione: { anno: number; nome: string }
  squadre: { id: number; nome: string }[]
  quota: number
  conti: Conto[]
  /** Dal più recente. */
  pagamenti: Pagamento[]
  /** Vero se chi paga le aste lo decide la classifica finale della stagione scorsa, già nell'app. */
  asteDaClassifica: boolean
}

export async function leggiCassa(): Promise<DatiCassa> {
  const { data: stagione, error } = await supabase
    .from('stagioni')
    .select('anno, nome')
    .eq('stato', 'in_corso')
    .single()
  if (error) throw new Error(spiega(error))
  const [squadre, quota, conti, pagamenti, finale] = await Promise.all([
    supabase.from('squadre').select('id, nome').order('nome'),
    supabase
      .from('parametri')
      .select('valore')
      .eq('stagione', stagione.anno)
      .eq('chiave', 'quota')
      .single(),
    supabase.from('cassa_conti').select('stagione, squadra, voce, quanti, importo'),
    supabase
      .from('cassa')
      .select('id, stagione, squadra, data, tipo, importo, nota, corregge, utenti(nome)')
      .order('data', { ascending: false })
      .order('id', { ascending: false })
      .overrideTypes<
        (Omit<Pagamento, 'autore'> & { utenti: { nome: string } })[],
        { merge: false }
      >(),
    supabase
      .from('dati_leghe')
      .select('squadra')
      .eq('stagione', stagione.anno - 1)
      .eq('momento', 'giugno')
      .limit(1),
  ])
  const errore = squadre.error ?? quota.error ?? conti.error ?? pagamenti.error ?? finale.error
  if (errore) throw new Error(spiega(errore))
  return {
    stagione: stagione as DatiCassa['stagione'],
    squadre: squadre.data!,
    quota: quota.data!.valore as number,
    conti: conti.data as Conto[],
    pagamenti: pagamenti.data!.map(({ utenti, ...p }) => ({ ...p, autore: utenti.nome })),
    asteDaClassifica: finale.data!.length > 0,
  }
}

const somma = (righe: { importo: number }[]) => righe.reduce((s, r) => s + r.importo, 0)

export type ContoSquadra = {
  conti: Conto[]
  pagamenti: Pagamento[]
  /** Ciò che resta dalle stagioni prima. */
  riporto: number
  dovuto: number
  versato: number
  /** Negativo se la squadra deve ancora pagare, positivo se la cassa deve dare. */
  saldo: number
}

export function contoSquadra(d: DatiCassa, squadra: number): ContoSquadra {
  const { anno } = d.stagione
  const conti = d.conti.filter((c) => c.squadra === squadra)
  const pagamenti = d.pagamenti.filter((p) => p.squadra === squadra)
  const ora = <T extends { stagione: number }>(righe: T[]) =>
    righe.filter((r) => r.stagione === anno)
  const saldo = somma(conti) + somma(pagamenti)
  return {
    conti: ora(conti),
    pagamenti: ora(pagamenti),
    riporto: saldo - somma(ora(conti)) - somma(ora(pagamenti)),
    dovuto: -somma(ora(conti).filter((c) => c.voce !== 'premio')),
    versato: somma(ora(pagamenti).filter((p) => p.tipo === 'versamento')),
    saldo,
  }
}

/** Gli euro che ci sono davvero: tutto ciò che è entrato meno ciò che è uscito. */
export const inCassa = (d: DatiCassa) => somma(d.pagamenti)

export const nomeConto = ({ voce, quanti }: Conto) =>
  ({
    aste: `${quanti} aste`,
    ulmi: 'ULMI',
    pareggi: quanti === 1 ? '1 pareggio' : `${quanti} pareggi`,
    sconfitte: quanti === 1 ? '1 sconfitta' : `${quanti} sconfitte`,
    premio: `Premio per il ${quanti}° posto`,
  })[voce]

export const registra = (p: {
  tipo: Tipo
  squadre: number[]
  importo: number
  data: string
  nota: string
}) =>
  chiama('cassa_registra', {
    p_tipo: p.tipo,
    p_squadre: p.squadre,
    p_importo: p.importo,
    p_data: p.data,
    p_nota: p.nota,
  })
export const correggi = (pagamento: number, motivo: string) =>
  chiama('cassa_correggi', { p_pagamento: pagamento, p_motivo: motivo })
export const salvaPaganti = (squadre: number[]) =>
  chiama('aste_paganti_salva', { p_squadre: squadre })
