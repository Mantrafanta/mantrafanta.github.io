/** Un menu che, senza scelta, mostra il suo nome. */
export function Filtro(p: {
  nome: string
  valore: string
  cambia: (valore: string) => void
  voci: string[]
  mostra?: (voce: string) => string
}) {
  return (
    <select
      aria-label={p.nome}
      value={p.valore}
      data-attivo={p.valore !== '' || undefined}
      onChange={(e) => p.cambia(e.target.value)}
    >
      <option value="">{p.nome}</option>
      {p.voci.map((v) => (
        <option key={v} value={v}>
          {p.mostra?.(v) ?? v}
        </option>
      ))}
    </select>
  )
}
