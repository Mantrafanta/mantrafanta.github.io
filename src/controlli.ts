import type { Diritto } from './diritti'
import { dataEstesa, numero } from './formato'
import { dopoMesi } from './prestiti'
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
  giocatori: Pick<Trattativa['giocatori'][number], 'giocatore' | 'da' | 'prestito_al'>[]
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
      // Prestare non è cedere: chi torna da un prestito era già suo.
      .filter((g) => g.da === squadra.id && !g.prestito_al)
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

type Scambiato = Trattativa['giocatori'][number]

/** Da 6 mesi a un anno; il 30 giugno va sempre bene, perché è la scadenza normale. */
export function controllaPrestito(g: Scambiato, effetto: string | null): Controllo[] {
  if (!g.prestito_al || !effetto) return []
  const testo =
    g.prestito_al > dopoMesi(effetto, 12)
      ? 'Dura più di un anno.'
      : g.prestito_al < dopoMesi(effetto, 6) && !g.prestito_al.endsWith('-06-30')
        ? 'Dura meno di 6 mesi e non finisce il 30 giugno.'
        : null
  return testo ? [{ titolo: `Durata del prestito di ${g.nome}`, testo, regola: '13.5' }] : []
}

/** Chi ha una recompra può riprendersi il giocatore prima che vada a un terzo. */
export function controllaRecompra(
  g: Scambiato,
  t: Pick<Trattativa, 'id' | 'proponente' | 'altra'>,
  recompra: Diritto[],
  squadra: (id: number) => string | undefined,
): Controllo[] {
  return recompra
    .filter(
      (d) =>
        d.giocatore === g.giocatore &&
        d.stato === 'aperto' &&
        d.titolare !== t.proponente &&
        d.titolare !== t.altra,
    )
    .map((d) => ({
      titolo: `${squadra(d.titolare)} ha la recompra su ${g.nome}`,
      testo:
        d.terzo === t.id && d.terzo_entro
          ? `Può riprenderlo fino al ${dataEstesa(d.terzo_entro)}. Fino ad allora si approva solo se rinuncia.`
          : 'Dalla proposta ha qualche giorno per riprenderlo.',
      regola: '13.5',
    }))
}
