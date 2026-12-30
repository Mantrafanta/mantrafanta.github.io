import { dataEstesa, numero } from './formato'

export type TipoCondizione = 'certa' | 'evento' | 'soglia' | 'libera' | 'gentiluomini'
export type Condizione = {
  tipo: TipoCondizione
  /** Uno dei giocatori scambiati, se la condizione lo riguarda. */
  giocatore: number | null
  paga: number | null
  importo: number | null
  massimo: number | null
  scadenza: string | null
  testo: string | null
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
}
export const conImporto = (tipo: TipoCondizione) => tipo !== 'libera' && tipo !== 'gentiluomini'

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
    c.scadenza && `${c.tipo === 'certa' ? 'il' : 'entro il'} ${dataEstesa(c.scadenza)}`,
    c.paga && `paga ${squadra(c.paga)}`,
  ]
    .filter(Boolean)
    .join(', ')
