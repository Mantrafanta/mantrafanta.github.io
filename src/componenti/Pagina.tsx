import type { ReactNode } from 'react'

type Pagina = {
  titolo: string
  /** Serve alla scheda del browser quando il titolo della pagina è un altro. */
  nome?: string
  /** Con uno stemma o una maglia il titolo sta su una testata verde. */
  figura?: ReactNode
  sotto?: ReactNode
  /** I numeri importanti, dentro la testata. */
  evidenza?: ReactNode
  children: ReactNode
}

export function Pagina(p: Pagina) {
  return (
    <>
      <title>{`${p.nome ?? p.titolo} · Mantrafanta`}</title>
      {p.figura ? (
        <header className="testata">
          <Campo />
          <div className="testata-titolo">
            {p.figura}
            <div>
              <h1>{p.titolo}</h1>
              {p.sotto && <p>{p.sotto}</p>}
            </div>
          </div>
          {p.evidenza}
        </header>
      ) : (
        <h1>{p.titolo}</h1>
      )}
      {p.children}
    </>
  )
}

/** Le linee di metà campo, come sfondo. */
export function Campo() {
  return (
    <svg className="campo-gioco" viewBox="0 0 200 200" aria-hidden="true">
      <path d="M100 0v200M100 58a42 42 0 1 0 0 84a42 42 0 0 0 0-84zM200 40h-38v120h38M200 72h-14v56h14M162 82a22 22 0 0 0 0 36" />
      <circle cx="100" cy="100" r="2.5" />
    </svg>
  )
}
