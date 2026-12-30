const QUANTI = 3

export function Passi({ passo, nome }: { passo: number; nome: string }) {
  return (
    <>
      <p className="sottotitolo">
        Passo {passo} di {QUANTI}: {nome}
      </p>
      <div className="passi" aria-hidden="true">
        {Array.from({ length: QUANTI }, (_, i) => (
          <span key={i} data-fatto={i < passo || undefined} />
        ))}
      </div>
    </>
  )
}
