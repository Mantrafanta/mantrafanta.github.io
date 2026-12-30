import { normalizza } from '../cerca'
import type { Reparto } from '../rose'

export type Noto = { id: number; nome: string; reparto: Reparto; serie_a: string | null }
/** Una riga di un file: ciò che manca nel file è null. */
export type DaAbbinare = {
  id: number | null
  nome: string | null
  reparto?: Reparto | null
  serie_a?: string | null
}
export type Abbinamento<T extends Noto> =
  | { stato: 'trovato'; giocatore: T }
  /** Forse è uno di questi: decide l'admin. */
  | { stato: 'da_verificare'; candidati: T[]; perche: string }
  | { stato: 'nuovo' }

/**
 * Riconosce i giocatori già presenti: prima per id, poi per nome. Un nome che somiglia soltanto
 * non si abbina mai da solo.
 */
export function abbina<T extends Noto>(righe: DaAbbinare[], noti: T[]): Abbinamento<T>[] {
  const perId = new Map(noti.map((g) => [g.id, g]))
  const perNome = new Map<string, T[]>()
  for (const g of noti) {
    const nome = compatto(g.nome)
    perNome.set(nome, [...(perNome.get(nome) ?? []), g])
  }
  const nelFile = new Set(righe.map((r) => r.id))

  return righe.map((r): Abbinamento<T> => {
    const stessoId = r.id === null ? undefined : perId.get(r.id)
    if (stessoId) {
      return r.nome === null || siSomigliano(r.nome, stessoId.nome)
        ? { stato: 'trovato', giocatore: stessoId }
        : { stato: 'da_verificare', candidati: [stessoId], perche: 'Stesso id, nome diverso' }
    }
    if (r.nome === null) return { stato: 'nuovo' }

    const uguali = perNome.get(compatto(r.nome)) ?? []
    if (r.id !== null) {
      // Chi compare nel file con il proprio id è di sicuro un'altra persona.
      const omonimi = uguali.filter((g) => !nelFile.has(g.id))
      return omonimi.length > 0
        ? { stato: 'da_verificare', candidati: omonimi, perche: 'Stesso nome, id diverso' }
        : { stato: 'nuovo' }
    }
    const [unico, ...altri] = distingui(uguali, r)
    if (unico && altri.length === 0) return { stato: 'trovato', giocatore: unico }
    if (unico)
      return {
        stato: 'da_verificare',
        candidati: [unico, ...altri],
        perche: 'Più giocatori con questo nome',
      }
    const simili = noti.filter((g) => siSomigliano(r.nome!, g.nome))
    return simili.length > 0
      ? { stato: 'da_verificare', candidati: distingui(simili, r), perche: 'Nome simile' }
      : { stato: 'nuovo' }
  })
}

const compatto = (nome: string) => normalizza(nome).replaceAll(' ', '')

/** Vero se le parole dell'uno sono tutte nell'altro: "El Azzouzi" e "El Azzouzi O.". */
function siSomigliano(a: string, b: string) {
  if (compatto(a) === compatto(b)) return true
  const [x, y] = [parole(a), parole(b)]
  return x.every((p) => y.includes(p)) || y.every((p) => x.includes(p))
}
/** Senza le iniziali, che hanno il punto: "Rossi A." e "Rossi Al." possono essere la stessa persona. */
function parole(nome: string) {
  const intere = nome.split(/\s+/).filter((p) => !p.endsWith('.'))
  return normalizza(intere.length > 0 ? intere.join(' ') : nome).split(' ')
}

/** Tra gli omonimi restano quelli con la squadra e il ruolo del file, se ce ne sono. */
function distingui<T extends Noto>(giocatori: T[], r: DaAbbinare) {
  let restano = giocatori
  for (const uguale of [
    (g: T) => !r.serie_a || (g.serie_a !== null && normalizza(g.serie_a) === normalizza(r.serie_a)),
    (g: T) => !r.reparto || g.reparto === r.reparto,
  ]) {
    const filtrati = restano.filter(uguale)
    if (filtrati.length > 0) restano = filtrati
  }
  return restano
}

type ConNomi = { id: number; nomi: { nome: string }[] }

/** La squadra si riconosce da uno qualsiasi dei suoi nomi, come nel database. */
export const trovaSquadra = <T extends ConNomi>(nome: string, squadre: T[]) =>
  squadre.find((s) => s.nomi.some((n) => normalizza(n.nome) === normalizza(nome)))
