import { numero } from './formato'
import { fuoriLimite, type InRosa, type Limiti } from './rose'
import type { SessioneMercato } from './sessioni'
import type { Conti, Trattativa } from './trattative'

/** Un avviso su una trattativa, con i punti del regolamento da cui viene. Avvisa, non blocca. */
export type Controllo = { titolo: string; testo: string; regola: string; grave?: boolean }

/** Rosa e crediti di una squadra dopo lo scambio. */
export function controllaConti(dopo: Conti, limiti: Limiti, mercatoAperto: boolean): Controllo[] {
  const avvisi: Controllo[] = []
  const rosa = fuoriLimite(dopo.giocatori, dopo.portieri, limiti)
  if (rosa.length > 0) {
    // Durante una sessione si può superare solo il massimo.
    const soloTroppi = rosa.length === 1 && dopo.giocatori > limiti.rosa_max
    const rimedio =
      soloTroppi && mercatoAperto
        ? ' È permesso solo a mercato aperto: va sistemata entro la chiusura.'
        : ''
    avvisi.push({
      titolo: 'Rosa fuori limite',
      testo: `${rosa.join('. ')}.${rimedio}`,
      regola: '7 e 17',
    })
  }
  if (dopo.crediti < 0) {
    const n = -dopo.crediti
    avvisi.push({
      titolo: 'Crediti sotto zero',
      testo: `Dopo lo scambio ${n === 1 ? 'manca 1 credito' : `mancano ${numero(n)} crediti`}.`,
      regola: '11 e 17',
      grave: true,
    })
  }
  return avvisi
}

/** Il divieto di riacquisto vale per il fantamercato estivo, che apre a luglio e finisce con le aste. */
const estiva = (s: SessioneMercato) => s.dal.slice(5) >= '07-01' && s.dal.slice(5) < '12-01'

export type Conclusa = Pick<Trattativa, 'id' | 'proponente' | 'altra' | 'sessione'> & {
  giocatori: Pick<Trattativa['giocatori'][number], 'giocatore' | 'da'>[]
}

/** Chi torna, con una trattativa, alla squadra che lo ha ceduto nella stessa sessione estiva. */
export function controllaRiacquisti(
  squadra: { id: number; nome: string },
  riceve: Pick<InRosa, 'giocatore' | 'nome'>[],
  concluse: Conclusa[],
  sessione: SessioneMercato | undefined,
): Controllo[] {
  if (!sessione || !estiva(sessione)) return []
  const ceduti = new Set(
    concluse
      .filter((t) => t.sessione === sessione.id)
      .flatMap((t) => t.giocatori)
      .filter((g) => g.da === squadra.id)
      .map((g) => g.giocatore),
  )
  return riceve
    .filter((g) => ceduti.has(g.giocatore))
    .map((g) => ({
      titolo: `Riacquisto vietato: ${g.nome}`,
      testo: `${squadra.nome} lo ha già ceduto in questa sessione e non può riprenderlo con una trattativa.`,
      regola: '8',
      grave: true,
    }))
}
