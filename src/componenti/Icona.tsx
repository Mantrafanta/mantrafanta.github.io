const TRACCIATI = {
  home: 'M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  maglia: 'M8 3.5c1 2 7 2 8 0l5.5 3.5-2.5 4.5-2-1V21H7V10.5l-2 1L2.5 7z',
  scambio: 'M3 8h16l-4-4M21 16H5l4 4',
  grafico: 'M3 21h18M6 21v-8M12 21V4M18 21V9',
  menu: 'M4 6h16M4 12h16M4 18h16',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 11v5.5M12 7.5v.4',
  avviso: 'M12 4 2.5 20h19zM12 10v5M12 17.3v.4',
  documento: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
  esci: 'M10 4H4v16h6M15 8l4 4-4 4M19 12H9',
  scudo: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  orologio: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 7v5l3 3',
  euro: 'M18 6a7 7 0 1 0 0 12M4 10.5h9M4 13.5h9',
  file: 'M6 3h8l5 5v13H6zM14 3v5h5',
  esterno: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  persone:
    'M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 0 0 0 7zM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3.5 2.7 3.5 5.5',
  regola: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  avanti: 'M9 5l7 7-7 7',
  indietro: 'M15 5l-7 7 7 7',
  fatto: 'M5 12.5l4.5 4.5L19 7.5',
  piu: 'M12 5v14M5 12h14',
} as const

export type NomeIcona = keyof typeof TRACCIATI

export function Icona({ nome, lato = 24 }: { nome: NomeIcona; lato?: number }) {
  return (
    <svg className="icona" viewBox="0 0 24 24" width={lato} height={lato} aria-hidden="true">
      <path d={TRACCIATI[nome]} />
    </svg>
  )
}
