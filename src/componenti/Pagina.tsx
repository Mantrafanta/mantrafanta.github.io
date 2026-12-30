import type { ReactNode } from 'react'

/** "nome" serve alla scheda del browser quando il titolo della pagina è un altro. */
export function Pagina(p: { titolo: string; nome?: string; children: ReactNode }) {
  return (
    <>
      <title>{`${p.nome ?? p.titolo} · Mantrafanta`}</title>
      <h1>{p.titolo}</h1>
      {p.children}
    </>
  )
}

export function InArrivo({ children }: { children: ReactNode }) {
  return (
    <div className="scheda">
      <span className="etichetta">In arrivo</span>
      <p>{children}</p>
    </div>
  )
}
