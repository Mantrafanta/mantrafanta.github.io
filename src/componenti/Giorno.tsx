const mesi = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', month: 'short' })

/** Il foglietto del calendario. La data per esteso è sempre scritta accanto. */
export function Giorno({ data }: { data: string }) {
  return (
    <span className="giorno" aria-hidden="true">
      <b>{Number(data.slice(8, 10))}</b>
      {mesi.format(new Date(data))}
    </span>
  )
}
