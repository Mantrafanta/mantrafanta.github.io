export function Passi({ passo, nome, di = 4 }: { passo: number; nome: string; di?: number }) {
  return (
    <>
      <p className="sottotitolo">
        Passo {passo} di {di}: {nome}
      </p>
      <div className="passi" aria-hidden="true">
        {Array.from({ length: di }, (_, i) => (
          <span key={i} data-fatto={i < passo || undefined} />
        ))}
      </div>
    </>
  )
}
