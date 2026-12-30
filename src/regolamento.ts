import { chiama, spiega } from './dati'
import { leggiParametri, type DatiParametri } from './parametri'
import { supabase } from './supabase'

export type Regolamento = {
  stagione: number
  testo: string
  differenze: string | null
  aggiornato_il: string
}
export type DatiRegolamento = {
  /** Dal più recente. */
  regolamenti: Regolamento[]
  parametri: DatiParametri
}
export async function leggiRegolamento(): Promise<DatiRegolamento> {
  const [regolamenti, parametri] = await Promise.all([
    supabase
      .from('regolamenti')
      .select('stagione, testo, differenze, aggiornato_il')
      .order('stagione', { ascending: false }),
    leggiParametri(),
  ])
  if (regolamenti.error) throw new Error(spiega(regolamenti.error))
  return { regolamenti: regolamenti.data, parametri }
}
export const salvaRegolamento = (stagione: number, testo: string, differenze: string) =>
  chiama('regolamento_salva', {
    p_stagione: stagione,
    p_testo: testo,
    p_differenze: differenze,
  })

export type Blocco =
  | { tipo: 'punto'; testo: string }
  | { tipo: 'testo'; testo: string }
  | { tipo: 'elenco'; voci: string[] }
  | { tipo: 'tabella'; righe: string[][] }
export type Capitolo = {
  titolo: string
  /** Per esempio "9"; vuoto se il titolo non comincia con un numero. */
  numero: string
  blocchi: Blocco[]
}

/** Il numero all'inizio di un titolo: "9.3 NBA" è il punto 9.3. */
export const numeroDi = (titolo: string) => /^\d+(?:\.\d+)*/.exec(titolo)?.[0] ?? ''

/** Le righe cominciano con "# " (capitolo), "## " (punto), "- " (elenco), "| " (tabella) o con niente. */
export function dividi(testo: string): Capitolo[] {
  const capitoli: Capitolo[] = []
  for (const riga of testo.split('\n').map((r) => r.trim())) {
    if (!riga) continue
    if (riga.startsWith('# ') || capitoli.length === 0) {
      const titolo = riga.startsWith('# ') ? riga.slice(2).trim() : 'Premessa'
      capitoli.push({ titolo, numero: numeroDi(titolo), blocchi: [] })
      if (riga.startsWith('# ')) continue
    }
    const { blocchi } = capitoli.at(-1)!
    const ultimo = blocchi.at(-1)
    if (riga.startsWith('## ')) blocchi.push({ tipo: 'punto', testo: riga.slice(3).trim() })
    else if (riga.startsWith('- ')) {
      const voce = riga.slice(2).trim()
      if (ultimo?.tipo === 'elenco') ultimo.voci.push(voce)
      else blocchi.push({ tipo: 'elenco', voci: [voce] })
    } else if (riga.startsWith('|')) {
      const celle = riga
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim())
      if (ultimo?.tipo === 'tabella') ultimo.righe.push(celle)
      else blocchi.push({ tipo: 'tabella', righe: [celle] })
    } else blocchi.push({ tipo: 'testo', testo: riga })
  }
  return capitoli
}

export type Trovato = { capitolo: Capitolo; punto: string; testo: string }
const semplice = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** I pezzi di testo che contengono tutte le parole cercate, con il punto in cui stanno. */
export function cercaNelTesto(capitoli: Capitolo[], cerca: string): Trovato[] {
  const parole = semplice(cerca).split(/\s+/).filter(Boolean)
  const trovati: Trovato[] = []
  for (const capitolo of capitoli) {
    let punto = capitolo.titolo
    const prova = (testo: string) => {
      // Vale anche se una parola sta nel titolo del punto.
      const dove = semplice(`${capitolo.titolo} ${punto} ${testo}`)
      const qui = semplice(testo)
      if (parole.every((p) => dove.includes(p)) && parole.some((p) => qui.includes(p)))
        trovati.push({ capitolo, punto, testo })
    }
    for (const b of capitolo.blocchi) {
      if (b.tipo === 'punto') {
        punto = b.testo
        prova(b.testo)
      } else if (b.tipo === 'testo') prova(b.testo)
      else if (b.tipo === 'elenco') b.voci.forEach(prova)
      else b.righe.forEach((r) => prova(r.join(', ')))
    }
  }
  return trovati
}
