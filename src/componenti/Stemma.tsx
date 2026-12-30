import { useId } from 'react'
import { useStemmi, type Colori } from '../stemmi'

/** Colori inventati, uno per squadra: fondo, disegno e fascia con le iniziali. */
const COLORI = [
  ['#c8372d', '#ffffff', '#7d1712'],
  ['#1f5fbf', '#f2c230', '#123a7a'],
  ['#1b1f24', '#ffffff', '#1b1f24'],
  ['#0f7a4d', '#ffffff', '#07492d'],
  ['#6b2fa0', '#f3d9ff', '#43186b'],
  ['#e07a10', '#1b1f24', '#1b1f24'],
  ['#2aa3c9', '#ffffff', '#0d4f68'],
  ['#8c1d3f', '#f0b429', '#5a0f27'],
  ['#f2c230', '#0f3b82', '#0f3b82'],
  ['#d94f87', '#1b1f24', '#1b1f24'],
] as const
const NEUTRI: Colori = ['#7c8a82', '#93a099', '#56635b']

const DISEGNI = [
  'M8 0h8v60H8zM24 0h8v60h-8zM40 0h8v60h-8z',
  'M24 0h24v60H24z',
  'M-4 14 40 -14 52 4 8 32zM-4 50 40 22 52 40 8 68z',
  'M0 6h48v8H0zM0 40h48v8H0z',
  'M24 -6 54 16v12L24 6 -6 28V16zM24 30 54 52v12L24 42 -6 64V52z',
] as const

const colori = (id: number | undefined): Colori =>
  id === undefined ? NEUTRI : COLORI[(id - 1) % COLORI.length]!
const disegno = (id: number) => DISEGNI[(id - 1) % DISEGNI.length]!

/** Al massimo due lettere; sigle societarie e anni non contano. */
export function iniziali(nome: string) {
  const parole = nome.split(/[\s'’-]+/).filter((p) => /^\p{L}/u.test(p))
  const utili = parole.filter((p) => !/^(asd|ssd|ac|as|fc|us|ss|di|del|della|de)$/i.test(p))
  const [prima, seconda] = utili.length > 0 ? utili : parole
  return ((seconda ? prima![0]! + seconda[0]! : prima?.slice(0, 2)) ?? '').toUpperCase()
}

/** Lo stemma caricato dalla squadra o, se non c'è, uno scudetto: colori e disegno dipendono dal suo numero. */
export function Stemma({ id, nome, lato = 36 }: { id: number; nome: string; lato?: number }) {
  const ritaglio = useId()
  const caricato = useStemmi().stemmi.get(id)
  if (caricato)
    // Il nome della squadra è sempre scritto accanto.
    return <img className="stemma" src={caricato.immagine} width={lato} height={lato} alt="" />
  const [fondo, segno, fascia] = colori(id)
  return (
    <svg className="stemma" viewBox="0 0 48 56" width={lato} height={lato} aria-hidden>
      <clipPath id={ritaglio}>
        <path d="M3 3h42v27c0 12-9 19-21 24C12 49 3 42 3 30z" />
      </clipPath>
      <g clipPath={`url(#${ritaglio})`}>
        <path d="M0 0h48v56H0z" fill={fondo} />
        <path d={disegno(id)} fill={segno} />
        <path d="M0 16h48v21H0z" fill={fascia} />
      </g>
      <path className="stemma-bordo" d="M3 3h42v27c0 12-9 19-21 24C12 49 3 42 3 30z" />
      <text x="24" y="32.3">
        {iniziali(nome)}
      </text>
    </svg>
  )
}

/** Le due squadre di una trattativa. */
export function Stemmi({ squadre }: { squadre: [id: number, nome: string | undefined][] }) {
  return (
    <span className="stemmi" aria-hidden="true">
      {squadre.map(([id, nome]) => (
        <Stemma key={id} id={id} nome={nome ?? ''} lato={30} />
      ))}
    </span>
  )
}

/** La maglia di un giocatore, con i colori della squadra che lo ha in rosa e il suo primo ruolo. */
export function Maglia({ squadra, testo }: { squadra: number | undefined; testo: string }) {
  const ritaglio = useId()
  const { stemmi } = useStemmi()
  const caricato = squadra === undefined ? undefined : stemmi.get(squadra)
  const [fondo, segno, fascia] = caricato?.colori ?? colori(squadra)
  const sagoma = 'M22 4c3 5 17 5 20 0l15 8-6 14-7-3v35a2 2 0 0 1-2 2H22a2 2 0 0 1-2-2V23l-7 3-6-14z'
  return (
    <svg className="maglia" viewBox="0 0 64 64" width="76" height="76" aria-hidden="true">
      <clipPath id={ritaglio}>
        <path d={sagoma} />
      </clipPath>
      <g clipPath={`url(#${ritaglio})`}>
        <path d="M0 0h64v64H0z" fill={fondo} />
        {squadra !== undefined && (
          <path d={disegno(squadra)} fill={segno} transform="translate(8 2)" />
        )}
        <path d="M0 27h64v18H0z" fill={fascia} />
      </g>
      <path className="stemma-bordo" d={sagoma} />
      <text x="32" y="41">
        {testo}
      </text>
    </svg>
  )
}
