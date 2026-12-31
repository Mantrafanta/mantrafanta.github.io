import { normalizza } from '../cerca'
import { RUOLI, type Reparto } from '../rose'
import type { Partita } from './calendario'
import type { Cella, Foglio } from './file'

export type NellaLista = {
  id: number
  nome: string
  reparto: Reparto
  ruoli: string[]
  serie_a: string | null
  /** FVM Mantra su 1.000, come nel file: la riduzione della Lega si applica al salvataggio. */
  fvm: number
  fuoriLista: boolean
}
/** L'export di Leghe ha solo il nome, quello per FantAsta solo l'id. */
export type NelleRose = { id: number | null; nome: string | null; costo: number }
export type SquadraNelFile = { nome: string; giocatori: NelleRose[] }
export type InClassifica = {
  posizione: number
  squadra: string
  giocate: number
  vinte: number
  pareggiate: number
  perse: number
  gol: number
}
type LettoRose = Problemi & {
  tipo: 'rose'
  squadre: SquadraNelFile[]
  /** Solo se le rose vengono dalla lista calciatori: tutti gli id della lista, anche senza squadra. */
  presenti?: number[]
}
type Problemi = {
  /** Con un errore il file non si può usare. */
  errori: string[]
  /** Cose da sapere, che non impediscono di andare avanti. */
  avvisi: string[]
}
export type Letto = Problemi &
  (
    | { tipo: 'lista'; giocatori: NellaLista[]; rose?: LettoRose }
    | LettoRose
    | { tipo: 'classifica'; squadre: InClassifica[] }
    | { tipo: 'calendario'; partite: Partita[]; perGiornata: number }
  )
export const TIPI: Record<Letto['tipo'], string> = {
  lista: 'Lista calciatori',
  rose: 'Rose',
  classifica: 'Classifica',
  calendario: 'Calendario',
}

// Per ogni dato, i titoli che la colonna può avere: il primo è quello da nominare se manca.
const COLONNE = {
  lista: {
    id: ['#', 'Id'],
    nome: ['Nome'],
    squadra: ['Sq.', 'Squadra'],
    reparto: ['R.', 'R'],
    ruoli: ['R.MANTRA', 'RM'],
    fvm: ['FVM/1000', 'FVM M'],
  },
  classifica: {
    posizione: ['Pos'],
    squadra: ['Squadra'],
    giocate: ['G'],
    vinte: ['V'],
    pareggiate: ['N'],
    perse: ['P'],
    gol: ['Gf'],
  },
} as const
const RIGHE_DI_TITOLO = 15

export function riconosci(fogli: Foglio[]): Letto {
  for (const foglio of fogli) {
    const letto = leggiCalendario(foglio) ?? leggiTabella(foglio) ?? leggiRose(foglio)
    if (letto) return letto
  }
  throw new Error(
    'Non riconosco questo file. Si possono caricare la lista calciatori, le rose, la classifica e il calendario.',
  )
}

const testo = (c: Cella | undefined) =>
  typeof c === 'string' ? c.replace(/\s+/g, ' ').trim() : typeof c === 'number' ? String(c) : ''
const titolo = (c: Cella | undefined) => testo(c).toLowerCase().replace(/[.\s]/g, '')

/** Un numero intero, anche scritto come testo; altrimenti niente. */
function intero(c: Cella | undefined) {
  const n = typeof c === 'number' ? c : /^-?\d+([.,]0+)?$/.test(testo(c)) ? parseInt(testo(c)) : NaN
  return Number.isInteger(n) ? n : null
}
/** Per i messaggi. Excel può aver trasformato un decimale come 7.12 nell'orario 07:12. */
const scritto = (c: Cella | undefined) =>
  c instanceof Date
    ? 'c’è una data o un orario al posto del numero'
    : testo(c)
      ? `«${testo(c)}» non è valido`
      : 'manca'

// ------------------------------------------------- Lista e classifica

function leggiTabella(foglio: Foglio): Letto | null {
  // Vince la riga con più titoli riconosciuti: così, se manca una colonna, si può dire quale.
  const [migliore] = (['lista', 'classifica'] as const)
    .flatMap((tipo) =>
      foglio.slice(0, RIGHE_DI_TITOLO).map((celle, riga) => {
        const nomi = Object.values(COLONNE[tipo])
        const trovate = nomi.filter((n) => trovaColonna(celle, n) >= 0).length
        return { tipo, riga, quota: trovate / nomi.length }
      }),
    )
    .filter((c) => c.quota >= 0.5)
    .sort((x, y) => y.quota - x.quota)
  if (!migliore) return null
  const { tipo, riga } = migliore
  const titoli = foglio[riga]!
  const righe = foglio.slice(riga + 1)
  if (tipo === 'classifica') return leggiClassifica(righe, riga + 2, posizioni(tipo, titoli))
  const colonna = (nome: string) => titoli.findIndex((c) => titolo(c) === nome)
  const lista = leggiLista(righe, riga + 2, posizioni(tipo, titoli), colonna('fuorilista'))
  const [colSquadra, colCosto] = [colonna('fantasquadra'), colonna('costo')]
  if (lista.errori.length > 0 || colSquadra < 0 || colCosto < 0) return lista
  const col = {
    id: trovaColonna(titoli, COLONNE.lista.id),
    nome: trovaColonna(titoli, COLONNE.lista.nome),
  }
  const rose = leggiRoseDallaLista(righe, riga + 2, {
    ...col,
    squadra: colSquadra,
    costo: colCosto,
  })
  return rose.squadre.length > 0 || rose.errori.length > 0
    ? { ...lista, rose: { ...rose, presenti: lista.giocatori.map((g) => g.id) } }
    : lista
}

const trovaColonna = (celle: Cella[], nomi: readonly string[]) =>
  celle.findIndex((c) => nomi.some((n) => titolo(n) === titolo(c)))

function posizioni<T extends keyof typeof COLONNE>(tipo: T, titoli: Cella[]) {
  const colonne = Object.entries(COLONNE[tipo]) as [string, readonly string[]][]
  const trovate = colonne.map(([dato, nomi]) => [dato, trovaColonna(titoli, nomi)] as const)
  const mancanti = colonne.filter((_, i) => trovate[i]![1] < 0).map(([, nomi]) => `«${nomi[0]}»`)
  if (mancanti.length > 0)
    throw new Error(
      `Sembra il file ${TIPI[tipo]}, ma ${
        mancanti.length === 1 ? 'manca la colonna' : 'mancano le colonne'
      } ${mancanti.join(', ')}.`,
    )
  return Object.fromEntries(trovate) as Record<keyof (typeof COLONNE)[T], number>
}

const REPARTI_NEL_FILE = ['P', 'D', 'C', 'A']

function leggiLista(
  righe: Foglio,
  prima: number,
  col: Record<keyof typeof COLONNE.lista, number>,
  colFuori: number,
): Problemi & { tipo: 'lista'; giocatori: NellaLista[] } {
  const errori: string[] = []
  const avvisi: string[] = []
  const giocatori = new Map<number, NellaLista>()
  righe.forEach((r, i) => {
    const nome = testo(r[col.nome])
    if (!nome && !testo(r[col.id])) return
    const id = intero(r[col.id])
    const reparto = testo(r[col.reparto]).toUpperCase()
    const ruoli = leggiRuoli(testo(r[col.ruoli]))
    const fvm = intero(r[col.fvm])
    const problema =
      id === null || id <= 0
        ? `id: ${scritto(r[col.id])}`
        : !nome
          ? 'manca il nome'
          : !REPARTI_NEL_FILE.includes(reparto)
            ? `ruolo: ${scritto(r[col.reparto])}`
            : !ruoli || (reparto === 'P') !== ruoli.includes('POR')
              ? `ruoli Mantra: ${scritto(r[col.ruoli])}`
              : fvm === null || fvm < 0
                ? `FVM: ${scritto(r[col.fvm])}`
                : null
    if (problema) {
      errori.push(`Riga ${prima + i}${nome && `, ${nome}`}: ${problema}`)
      return
    }
    const g: NellaLista = {
      id: id!,
      nome,
      reparto: reparto as Reparto,
      ruoli: ruoli!,
      serie_a: testo(r[col.squadra]) || null,
      fvm: fvm!,
      fuoriLista: colFuori >= 0 && testo(r[colFuori]) !== '',
    }
    const gia = giocatori.get(g.id)
    if (!gia) giocatori.set(g.id, g)
    else if (JSON.stringify(gia) === JSON.stringify(g))
      avvisi.push(`${nome} è ripetuto: conta una volta`)
    else
      errori.push(
        `Riga ${prima + i}: l'id ${g.id} è sia di ${gia.nome} sia di ${nome}, con dati diversi`,
      )
  })
  if (giocatori.size === 0 && errori.length === 0) errori.push('Il file non contiene giocatori')
  return { tipo: 'lista', giocatori: [...giocatori.values()], errori, avvisi }
}

/** La lista scaricata dalla Lega dice anche di chi è ogni giocatore e quanto è costato. */
function leggiRoseDallaLista(
  righe: Foglio,
  prima: number,
  col: { id: number; nome: number; squadra: number; costo: number },
): LettoRose {
  const errori: string[] = []
  const visti = new Set<number>()
  const squadre = new Map<string, SquadraNelFile>()
  righe.forEach((r, i) => {
    const id = intero(r[col.id])
    const squadra = testo(r[col.squadra])
    if (id === null || !squadra || visti.has(id)) return
    visti.add(id)
    const nome = testo(r[col.nome])
    const costo = intero(r[col.costo])
    if (costo === null || costo < 0) {
      errori.push(`Riga ${prima + i}, ${nome}, costo: ${scritto(r[col.costo])}`)
      return
    }
    const s = squadre.get(squadra) ?? { nome: squadra, giocatori: [] }
    s.giocatori.push({ id, nome, costo })
    squadre.set(squadra, s)
  })
  return { tipo: 'rose', squadre: [...squadre.values()], errori, avvisi: [] }
}

/** "T/A", "W;A" e "Pc" diventano ["T", "A"], ["W", "A"] e ["PC"]; con un ruolo sconosciuto, niente. */
export function leggiRuoli(scritti: string) {
  const ruoli = scritti
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter(Boolean)
  return ruoli.length > 0 && ruoli.every((r) => RUOLI.includes(r)) ? [...new Set(ruoli)] : null
}

function leggiClassifica(
  righe: Foglio,
  prima: number,
  col: Record<keyof typeof COLONNE.classifica, number>,
): Letto {
  const errori: string[] = []
  const squadre: InClassifica[] = []
  righe.forEach((r, i) => {
    const squadra = testo(r[col.squadra])
    if (!squadra) return
    const numero = (dato: Exclude<keyof typeof col, 'squadra'>) => {
      const n = intero(r[col[dato]])
      if (n === null || n < 0)
        errori.push(
          `Riga ${prima + i}, ${squadra}, colonna ${COLONNE.classifica[dato][0]}: ${scritto(r[col[dato]])}`,
        )
      return n ?? 0
    }
    squadre.push({
      posizione: numero('posizione'),
      squadra,
      giocate: numero('giocate'),
      vinte: numero('vinte'),
      pareggiate: numero('pareggiate'),
      perse: numero('perse'),
      gol: numero('gol'),
    })
  })
  if (squadre.length === 0) errori.push('Il file non contiene squadre')
  return { tipo: 'classifica', squadre, errori, avvisi: [] }
}

const GIORNATA = /^(\d+)[ªa°]? giornata lega$/i

/** Le giornate sono affiancate: sotto ogni titolo casa, due fantapunti, fuori e risultato. */
function leggiCalendario(foglio: Foglio): Letto | null {
  if (!foglio.slice(0, RIGHE_DI_TITOLO).some((r) => r.some((c) => GIORNATA.test(testo(c)))))
    return null
  const errori: string[] = []
  const partite: Partita[] = []
  const perGiornata = new Map<number, number>()
  // Colonna del titolo e giornata a cui appartengono le righe che seguono.
  const aperte = new Map<number, number>()
  foglio.forEach((r, i) => {
    const titoli = r.flatMap((c, colonna) => {
      const trovato = GIORNATA.exec(testo(c))
      return trovato ? [[colonna, Number(trovato[1])] as const] : []
    })
    if (titoli.length > 0) {
      aperte.clear()
      for (const [colonna, giornata] of titoli) {
        if (perGiornata.has(giornata)) errori.push(`La ${giornata}ª giornata compare due volte`)
        aperte.set(colonna, giornata)
        perGiornata.set(giornata, 0)
      }
      return
    }
    for (const [colonna, giornata] of aperte) {
      const [casa, fuori] = [testo(r[colonna]), testo(r[colonna + 3])]
      if (!casa && !fuori) continue
      const dove = `Riga ${i + 1}, ${giornata}ª giornata`
      if (!casa || !fuori) {
        errori.push(`${dove}: manca una squadra`)
        continue
      }
      perGiornata.set(giornata, perGiornata.get(giornata)! + 1)
      const risultato = testo(r[colonna + 4])
      // Non ancora giocata.
      if (risultato === '' || risultato === '-') continue
      const gol = /^(\d+) ?- ?(\d+)$/.exec(risultato)
      if (!gol) {
        errori.push(`${dove}, risultato: ${scritto(r[colonna + 4])}`)
        continue
      }
      const punti = (c: Cella | undefined) => Number(testo(c).replace(',', '.')) || 0
      partite.push({
        giornata,
        casa,
        fuori,
        golCasa: Number(gol[1]),
        golFuori: Number(gol[2]),
        puntiCasa: punti(r[colonna + 1]),
        puntiFuori: punti(r[colonna + 2]),
      })
    }
  })
  return {
    tipo: 'calendario',
    partite,
    perGiornata: Math.max(0, ...perGiornata.values()),
    errori,
    avvisi: [],
  }
}

// ---------------------------------------------------------------- Rose

type Blocco = SquadraNelFile & { totale: number | null }

function leggiRose(foglio: Foglio): Letto | null {
  const errori: string[] = []
  const blocchi = leggiRosePerId(foglio, errori) ?? leggiRoseAffiancate(foglio, errori)
  if (!blocchi) return null
  const avvisi: string[] = []

  const nomi = new Set<string>()
  const squadre = blocchi.map(({ nome, giocatori, totale }) => {
    if (nomi.has(normalizza(nome))) errori.push(`${nome} compare due volte`)
    nomi.add(normalizza(nome))
    const somma = giocatori.reduce((t, g) => t + g.costo, 0)
    if (totale !== null && somma !== totale)
      errori.push(`${nome}: la somma dei costi è ${somma}, ma il totale del file è ${totale}`)
    return { nome, giocatori: senzaRipetuti(nome, giocatori, errori, avvisi) }
  })

  // Chi è in due squadre di solito è in prestito: lo sa l'app, non il file (vedi rose.ts).
  return { tipo: 'rose', squadre, errori, avvisi }
}

const chiave = (g: NelleRose) => (g.id === null ? normalizza(g.nome!) : String(g.id))
const etichetta = (g: NelleRose) => g.nome ?? `id ${g.id}`

function senzaRipetuti(
  squadra: string,
  giocatori: NelleRose[],
  errori: string[],
  avvisi: string[],
) {
  const visti = new Map<string, NelleRose>()
  for (const g of giocatori) {
    const gia = visti.get(chiave(g))
    if (!gia) visti.set(chiave(g), g)
    else if (gia.costo === g.costo)
      avvisi.push(`${squadra}: ${etichetta(g)} è ripetuto, conta una volta`)
    else
      errori.push(
        `${squadra}: ${etichetta(g)} compare due volte, con costi ${gia.costo} e ${g.costo}`,
      )
  }
  return [...visti.values()]
}

/** Formato per FantAsta: id, costo, squadra; una riga di "$" separa le squadre. */
function leggiRosePerId(foglio: Foglio, errori: string[]): Blocco[] | null {
  if (!foglio.some((r) => r.length >= 3 && r.slice(0, 3).every((c) => testo(c) === '$')))
    return null
  const squadre = new Map<string, Blocco>()
  foglio.forEach((r, i) => {
    if (r.every((c) => testo(c) === '' || testo(c) === '$')) return
    const id = intero(r[0])
    const costo = intero(r[1])
    const nome = testo(r[2])
    if (id === null || id <= 0) errori.push(`Riga ${i + 1}, id: ${scritto(r[0])}`)
    else if (costo === null || costo < 0) errori.push(`Riga ${i + 1}, costo: ${scritto(r[1])}`)
    else if (!nome) errori.push(`Riga ${i + 1}: manca la squadra`)
    else {
      const s = squadre.get(nome) ?? { nome, giocatori: [], totale: null }
      s.giocatori.push({ id, nome: null, costo })
      squadre.set(nome, s)
    }
  })
  return [...squadre.values()]
}

/** Export di Leghe: una squadra accanto all'altra, con nome e costo; in fondo il totale. */
function leggiRoseAffiancate(foglio: Foglio, errori: string[]): Blocco[] | null {
  const riga = foglio
    .slice(0, RIGHE_DI_TITOLO)
    .findIndex((r) => r.some((c, i) => titolo(c) === 'costo' && testo(r[i - 1])))
  if (riga < 0) return null
  const titoli = foglio[riga]!
  const blocchi: Blocco[] = []
  titoli.forEach((c, colonna) => {
    const nome = testo(c)
    if (!nome || titolo(c) === 'costo') return
    if (titolo(titoli[colonna + 1]) !== 'costo') {
      errori.push(`${nome}: manca la colonna «costo»`)
      return
    }
    const s: Blocco = { nome, giocatori: [], totale: null }
    let finita = false
    foglio.slice(riga + 1).forEach((r, i) => {
      const giocatore = testo(r[colonna])
      const cella = r[colonna + 1]
      if (!giocatore && !testo(cella)) return
      const dove = `Riga ${riga + i + 2}, ${nome}${giocatore && `, ${giocatore}`}`
      const costo = intero(cella)
      if (finita) errori.push(`${dove}: è sotto la riga del totale`)
      else if (!giocatore) errori.push(`${dove}: c'è un costo senza giocatore`)
      else if (costo === null || costo < 0) errori.push(`${dove}, costo: ${scritto(cella)}`)
      else if (giocatore.toLowerCase() === 'totale') {
        s.totale = costo
        finita = true
      } else s.giocatori.push({ id: null, nome: giocatore, costo })
    })
    if (!finita) errori.push(`${nome}: manca la riga «totale», il file può essere incompleto`)
    blocchi.push(s)
  })
  return blocchi
}
