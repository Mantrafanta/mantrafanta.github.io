type Props = { passo: number; nome: string; di?: number; cosa?: string }

export function Passi({ passo, nome, di = 4, cosa = 'Passo' }: Props) {
  return (
    <>
      <p className="sottotitolo">
        {cosa} {passo} di {di}: {nome}
      </p>
      <div className="passi" aria-hidden="true">
        {Array.from({ length: di }, (_, i) => (
          <span key={i} data-fatto={i < passo || undefined} />
        ))}
      </div>
    </>
  )
}
