/** Pochi numeri importanti, in evidenza sopra il resto. */
export function Numeri({ voci }: { voci: [nome: string, valore: string][] }) {
  return (
    <dl className="numeri">
      {voci.map(([nome, valore]) => (
        <div key={nome}>
          <dt>{nome}</dt>
          <dd>{valore}</dd>
        </div>
      ))}
    </dl>
  )
}
