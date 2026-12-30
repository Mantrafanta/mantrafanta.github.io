import { spiega } from './dati'
import { oggi } from './prestiti'
import { componiSquadra, type DatiRose, type InRosa, type Squadra } from './rose'
import { supabase } from './supabase'

/** Una trattativa conclusa che diventerà effettiva più avanti. */
export type Futura = {
  id: number
  proponente: number
  altra: number
  effetto_il: string
  giocatori: { giocatore: number; da: number; prestito_al: string | null }[]
}

/** Dalla prima all'ultima a diventare effettiva. */
export async function leggiFuture(): Promise<Futura[]> {
  const { data, error } = await supabase
    .from('trattative')
    .select(
      'id, proponente, altra, effetto_il, giocatori:trattative_giocatori(giocatore, da, prestito_al)',
    )
    .eq('stato', 'approvata')
    .gt('effetto_il', oggi())
    .order('effetto_il')
    .order('id')
    .overrideTypes<Futura[], { merge: false }>()
  if (error) throw new Error(spiega(error))
  return data
}

export type TipoMossa = 'In arrivo' | 'In partenza' | 'Riscattato'
export type Mossa = {
  tipo: TipoMossa
  trattativa: number
  dal: string
  /** Da chi arriva o a chi va. */
  squadra: number
}
/** Un giocatore e, se una trattativa conclusa lo riguarda, che cosa gli succederà. */
export type InVista = InRosa & { mossa?: Mossa }
export type Vista = Omit<Squadra, 'rosa' | 'ceduti'> & {
  rosa: InVista[]
  ceduti: InVista[]
  /** Solo nella vista prevista: chi non ci sarà più. */
  partenze: InVista[]
}

/**
 * La rosa di oggi e quella che si avrà dopo le trattative concluse. Chi è venduto cambia proprietaria e perde
 * il contratto; chi va in prestito cambia solo squadra.
 */
export function prevedi(dati: DatiRose, s: Squadra, future: Futura[]) {
  const prima = dati.squadre.flatMap((x) => x.rosa)
  const dopo = new Map(prima.map((g) => [g.giocatore, g]))
  const passaggi = new Map<number, Omit<Mossa, 'tipo' | 'squadra'> & { da: number; a: number }>()
  /** Con quale trattativa lascia questa squadra, anche se poi ne cambia un'altra. */
  const partito = new Map<number, Mossa>()
  for (const t of future)
    for (const { giocatore, da, prestito_al } of t.giocatori) {
      const g = dopo.get(giocatore)
      if (!g) continue
      const a = da === t.proponente ? t.altra : t.proponente
      passaggi.set(giocatore, { trattativa: t.id, dal: t.effetto_il, da, a })
      if (g.squadra === s.id && a !== s.id)
        partito.set(giocatore, {
          tipo: 'In partenza',
          trattativa: t.id,
          dal: t.effetto_il,
          squadra: a,
        })
      dopo.set(
        giocatore,
        prestito_al
          ? { ...g, squadra: a, prestito_al }
          : {
              ...g,
              proprietaria: a,
              squadra: a,
              prestito_al: null,
              contratto_al: null,
              contratto_anni: null,
            },
      )
    }

  const partenza = (g: InRosa): Mossa | undefined => {
    const [p, d] = [passaggi.get(g.giocatore), dopo.get(g.giocatore)!]
    if (!p || d.squadra === s.id) return undefined
    return (
      partito.get(g.giocatore) ?? {
        tipo: 'In partenza',
        trattativa: p.trattativa,
        dal: p.dal,
        squadra: p.a,
      }
    )
  }
  const arrivo = (g: InRosa): Mossa | undefined => {
    const p = passaggi.get(g.giocatore)
    const era = prima.find((x) => x.giocatore === g.giocatore)!
    if (!p || (era.squadra === s.id && era.proprietaria === g.proprietaria)) return undefined
    const tipo = era.squadra === s.id ? 'Riscattato' : 'In arrivo'
    return { tipo, trattativa: p.trattativa, dal: p.dal, squadra: p.da }
  }
  const con =
    (mossa: (g: InRosa) => Mossa | undefined) =>
    (g: InRosa): InVista => {
      const m = mossa(g)
      return m ? { ...g, mossa: m } : g
    }

  const attuale: Vista = {
    ...s,
    rosa: s.rosa.map(con(partenza)),
    ceduti: s.ceduti.map(con(partenza)),
    partenze: [],
  }
  const tutti = [...dopo.values()].toSorted((a, b) => a.nome.localeCompare(b.nome, 'it'))
  const poi = componiSquadra(s, tutti, dati.limiti)
  const partenze = [...attuale.rosa, ...attuale.ceduti]
    .filter((g) => g.mossa)
    .map((g): InVista => ({ ...dopo.get(g.giocatore)!, mossa: g.mossa }))
  const partiti = new Set(partenze.map((g) => g.giocatore))
  const prevista: Vista = {
    ...poi,
    rosa: poi.rosa.map(con(arrivo)),
    ceduti: poi.ceduti.filter((g) => !partiti.has(g.giocatore)),
    partenze,
  }
  return { attuale, prevista }
}
