export const numero = (n: number) => n.toLocaleString('it-IT')
/** Un importo che entra o esce, con il segno sempre scritto. */
export const conSegno = (n: number) => (n > 0 ? `+${numero(n)}` : numero(n).replace('-', '−'))

const giorno = (stile: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', ...stile })
  return (data: string) => f.format(new Date(data))
}
export const dataEstesa = giorno({ day: 'numeric', month: 'long', year: 'numeric' })
export const dataBreve = giorno({ day: '2-digit', month: '2-digit', year: 'numeric' })
const perMese = giorno({ month: 'long', year: 'numeric' })
/** Per esempio "Giugno 2027". */
export const mese = (data: string) => {
  const m = perMese(data)
  return m[0]!.toUpperCase() + m.slice(1)
}
export const anno = (data: string) => data.slice(0, 4)
/** Giorno e ora di un momento preciso, nell'ora italiana. */
export const dataOra = (momento: string) =>
  new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(momento))
