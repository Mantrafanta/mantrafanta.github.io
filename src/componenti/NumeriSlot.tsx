/** Quanti ne sono usati su quanti se ne possono usare. */
export function NumeriSlot({ voci }: { voci: [nome: string, usati: number, massimo: number][] }) {
  return (
    <dl className="numeri">
      {voci.map(([nome, usati, massimo]) => (
        <div key={nome} className={usati > massimo ? 'tono-errore' : 'tono-ok'}>
          <dt>{nome}</dt>
          <dd>
            {usati}/{massimo}
          </dd>
        </div>
      ))}
    </dl>
  )
}
