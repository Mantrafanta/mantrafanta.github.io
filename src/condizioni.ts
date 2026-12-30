import { dataEstesa, numero } from './formato'

export type TipoDiritto = 'riscatto' | 'obbligo' | 'controriscatto' | 'recompra' | 'proroga'
export type TipoCondizione = 'certa' | 'evento' | 'soglia' | 'libera' | 'gentiluomini' | TipoDiritto
export type Condizione = {
  tipo: TipoCondizione
  /** Uno dei giocatori scambiati, se la condizione lo riguarda. */
  giocatore: number | null
  /** Per un diritto è la squadra che lo esercita. */
  paga: number | null
  importo: number | null
  massimo: number | null
  scadenza: string | null
  testo: string | null
  /** Solo per i diritti: da quando si esercita e, per una proroga, il nuovo ultimo giorno. */
  dal: string | null
  fino_al: string | null
}

export const TIPI: Record<TipoCondizione, { nome: string; nota: string }> = {
  certa: { nome: 'Pagamento a data certa', nota: 'Per esempio 6 crediti a gennaio.' },
  evento: {
    nome: 'Un importo per ogni volta',
    nota: 'Per esempio 1 credito per ogni presenza, al massimo 11.',
  },
  soglia: { nome: 'Un importo se succede', nota: 'Per esempio 3 crediti se fa 30 presenze.' },
  libera: { nome: 'Accordo particolare', nota: 'Solo testo: l’app lo ricorda, non lo calcola.' },
  gentiluomini: {
    nome: 'Clausola dei gentiluomini',
    nota: 'Che cosa succede se qualcosa cambia prima del trasferimento.',
  },
  riscatto: {
    nome: 'Diritto di riscatto',
    nota: 'Chi riceve il prestito può comprare il giocatore.',
  },
  obbligo: {
    nome: 'Obbligo di riscatto',
    nota: 'Chi riceve il prestito alla scadenza lo deve comprare.',
  },
  controriscatto: {
    nome: 'Controriscatto',
    nota: 'Dopo il riscatto, chi lo aveva prestato può riprenderlo.',
  },
  proroga: { nome: 'Proroga', nota: 'Chi riceve il prestito può allungarlo.' },
  recompra: { nome: 'Recompra', nota: 'Chi cede il giocatore può ricomprarlo.' },
}
export const conImporto = (tipo: TipoCondizione) => tipo !== 'libera' && tipo !== 'gentiluomini'
export const DIRITTI: TipoDiritto[] = [
  'riscatto',
  'obbligo',
  'controriscatto',
  'proroga',
  'recompra',
]
export const eDiritto = (tipo: TipoCondizione): tipo is TipoDiritto =>
  (DIRITTI as TipoCondizione[]).includes(tipo)
/** La recompra vale per una cessione definitiva, gli altri diritti per un prestito. */
export const compatibile = (tipo: TipoCondizione, prestito: boolean) =>
  !eDiritto(tipo) || (tipo === 'recompra') !== prestito
/** Riprende il giocatore chi lo ha ceduto; gli altri diritti sono di chi lo riceve. */
export const spettaACede = (tipo: TipoDiritto) => tipo === 'recompra' || tipo === 'controriscatto'

/** Per esempio "3 cr se fa 30 presenze". */
export function titoloCondizione(c: Condizione) {
  const cr = `${numero(c.importo ?? 0)} cr`
  switch (c.tipo) {
    case 'certa':
      return cr
    case 'evento':
      return `${cr} per ogni ${c.testo}${c.massimo ? `, massimo ${numero(c.massimo)}` : ''}`
    case 'soglia':
      return `${cr} se ${c.testo}`
    case 'libera':
      return c.testo!
    case 'gentiluomini':
      return `Clausola dei gentiluomini: ${c.testo}`
    case 'proroga':
      return `Proroga fino al ${dataEstesa(c.fino_al!)} a ${cr}`
    default:
      return `${TIPI[c.tipo].nome} a ${cr}`
  }
}

/** Per esempio "Verdi, entro il 30 giugno 2027, paga Real Prova". */
export const dettaglioCondizione = (
  c: Condizione,
  giocatori: { giocatore: number; nome: string }[],
  squadra: (id: number) => string | undefined,
) =>
  [
    giocatori.find((g) => g.giocatore === c.giocatore)?.nome,
    c.dal && `dal ${dataEstesa(c.dal)}`,
    c.scadenza
      ? `${c.tipo === 'certa' ? 'il' : 'entro il'} ${dataEstesa(c.scadenza)}`
      : c.tipo === 'recompra' && 'entro una settimana prima dell’asta principale',
    c.paga && `${eDiritto(c.tipo) ? 'spetta a' : 'paga'} ${squadra(c.paga)}`,
  ]
    .filter(Boolean)
    .join(', ')
