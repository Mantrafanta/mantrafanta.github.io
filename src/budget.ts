import type { Movimento, VoceBudget } from './rose'

/** Le voci del budget nell'ordine in cui si leggono, con le causali dei movimenti che le compongono. */
const VOCI: { nome: string; causali: string[] }[] = [
  { nome: 'Residui', causali: ['residuo'] },
  { nome: 'Trattative', causali: ['trattativa'] },
  { nome: 'Asta e acquisti', causali: ['asta'] },
  { nome: 'Svincoli', causali: ['svincolo'] },
  { nome: 'Bonus e malus', causali: ['gol', 'dirigenza', 'coppa', 'ulmi', 'multa', 'gettoni'] },
  { nome: 'NBA', causali: ['nba'] },
  { nome: 'Conferme e contratti', causali: ['conferma', 'contratto'] },
  { nome: 'Rettifiche', causali: ['rettifica'] },
]

export type Importi = { attuale: number; previsto: number }
export type Budget = {
  rosa: Importi
  /** Tutto ciò che non è rosa: quanto resta da spendere. */
  crediti: Importi
  totale: Importi
  /** Solo le voci che hanno movimenti. */
  voci: (Importi & { nome: string; causali: string[] })[]
}

const somma = (righe: Importi[]): Importi => ({
  attuale: righe.reduce((n, r) => n + r.attuale, 0),
  previsto: righe.reduce((n, r) => n + r.previsto, 0),
})

export function componi(righe: Omit<VoceBudget, 'squadra'>[]): Budget {
  const rosa = righe.filter((r) => r.voce === 'valore_rosa')
  const movimenti = righe.filter((r) => r.voce !== 'valore_rosa')
  return {
    rosa: somma(rosa),
    crediti: somma(movimenti),
    totale: somma(righe),
    voci: VOCI.map((v) => ({ ...v, righe: movimenti.filter((r) => v.causali.includes(r.voce)) }))
      .filter((v) => v.righe.length > 0)
      .map(({ righe, ...v }) => ({ ...v, ...somma(righe) })),
  }
}

export const dellaVoce = (movimenti: Movimento[], causali: string[]) =>
  movimenti.filter((m) => causali.includes(m.causale))
