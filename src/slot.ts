/** Le regole degli 8+3, le stesse di interno.problema_slot nel database (regolamento 12.1, 12.3 e 14.4). */
export type LimitiSlot = {
  slot_ordinari: number
  slot_extra: number
  slot_u21_coppa: number
  triennali_max: number
  biennali_max: number
}
export const CHIAVI_SLOT = [
  'slot_ordinari',
  'slot_extra',
  'slot_u21_coppa',
  'triennali_max',
  'biennali_max',
]
export type Mantenuti = {
  triennali: number
  biennali: number
  conferme: number
  estivi: number
  u21: number
  /** Ha vinto l'ultima Coppa: ha uno slot in più, solo per un U21. */
  coppa?: boolean
}

/**
 * I contratti stanno solo negli slot ordinari, le conferme solo in quelli extra. Acquisti estivi e U21 prendono
 * prima quelli ordinari, così restano più posti per le conferme.
 */
export function contaSlot(l: LimitiSlot, m: Mantenuti) {
  const contratti = m.triennali + m.biennali
  const coppa = m.coppa ? l.slot_u21_coppa : 0
  const inCoppa = Math.min(m.u21, coppa)
  const altri = m.estivi + m.u21 - inCoppa
  const altriOrdinari = Math.min(altri, Math.max(0, l.slot_ordinari - contratti))
  const massimo = l.slot_ordinari + l.slot_extra + coppa
  const totale = contratti + m.conferme + m.estivi + m.u21
  const problemi: string[] = []
  const controlla = (n: number, max: number, nome: string) => {
    if (n > max) problemi.push(`${n} ${nome}, il massimo è ${max}`)
  }
  controlla(m.triennali, l.triennali_max, 'contratti da 3 ANNI')
  controlla(m.biennali, l.biennali_max, 'contratti da 2 ANNI')
  controlla(contratti, l.slot_ordinari, 'contratti')
  controlla(m.conferme, l.slot_extra, 'conferme')
  controlla(totale, l.slot_ordinari + l.slot_extra + inCoppa, 'giocatori')
  return {
    contratti,
    totale,
    massimo,
    ordinari: Math.max(0, l.slot_ordinari - contratti - altriOrdinari),
    extra: Math.max(0, l.slot_extra - m.conferme - (altri - altriOrdinari)),
    coppa: coppa - inCoppa,
    problemi,
  }
}
export type Conteggio = ReturnType<typeof contaSlot>

/** Per esempio "Restano 4 posti: 3 ordinari e 1 extra." */
export function postiLiberi({ ordinari, extra, coppa }: Conteggio) {
  const n = ordinari + extra + coppa
  if (n === 0) return 'Non restano posti.'
  const parti = [
    ordinari && `${ordinari} ${ordinari === 1 ? 'ordinario' : 'ordinari'}`,
    extra && `${extra} extra`,
    coppa && `${coppa} per un U21, dalla Coppa`,
  ].filter(Boolean)
  const elenco = parti.length > 1 ? `${parti.slice(0, -1).join(', ')} e ${parti.at(-1)}` : parti[0]
  return `${n === 1 ? 'Resta 1 posto' : `Restano ${n} posti`}: ${elenco}.`
}
