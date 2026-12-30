export type Periodo = { dal: string; al: string }

const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' })
/** Oggi in Italia, come lo vede il database. */
export const oggi = () => iso.format(new Date())

/** Da oggi al prossimo 30 giugno, la scadenza standard del regolamento. */
export function periodoStandard(giorno = oggi()): Periodo {
  const anno = Number(giorno.slice(0, 4))
  return { dal: giorno, al: `${giorno.slice(5) < '06-30' ? anno : anno + 1}-06-30` }
}
