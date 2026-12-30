import { leggiAvvisi, type Avvisato } from './avvisi'
import { leggiCalendario, type Calendario } from './calendario'
import { spiega } from './dati'
import { oggi } from './prestiti'
import { leggiRose, type Limiti, type Squadra } from './rose'
import { leggiScadenze, type Scadenza } from './scadenze'
import type { SessioneMercato } from './sessioni'
import { leggiStagione } from './stagione'
import { supabase } from './supabase'
import { leggiMercato, type DatiMercato, type Trattativa } from './trattative'

export type Prossima = { data: string; testo: string }
export type DatiHome = {
  avvisi: Avvisato[]
  fase: string
  prossima: Prossima | undefined
  /** Vuota per chi non è presidente di una squadra. */
  mia: Squadra | undefined
  limiti: Limiti & { slot_ordinari: number }
  scadenze: Scadenza[]
  ultime: Trattativa[]
  squadre: DatiMercato['squadre']
}

export async function leggiHome(squadra: number | undefined): Promise<DatiHome> {
  const [avvisi, stagione, calendario, rose, scadenze, mercato, slot] = await Promise.all([
    leggiAvvisi(),
    leggiStagione(),
    leggiCalendario(),
    leggiRose(),
    leggiScadenze(),
    leggiMercato(),
    supabase.from('parametri').select('stagione, valore').eq('chiave', 'slot_ordinari'),
  ])
  if (slot.error) throw new Error(spiega(slot.error))
  return {
    avvisi,
    fase: stagione.fasi.find((f) => f.fase === stagione.attuale)!.nome,
    prossima: prossimaData(calendario, mercato.sessioni),
    mia: rose.squadre.find((s) => s.id === squadra),
    limiti: {
      ...rose.limiti,
      slot_ordinari: slot.data.find((p) => p.stagione === rose.stagione)!.valore as number,
    },
    // Le condizioni già da controllare restano: sono le più urgenti.
    scadenze: scadenze.scadenze.filter((s) => !squadra || s.squadre.includes(squadra)).slice(0, 3),
    ultime: mercato.trattative
      .filter((t) => t.stato === 'approvata')
      .toSorted((a, b) => (b.effetto_il ?? '').localeCompare(a.effetto_il ?? '') || b.id - a.id)
      .slice(0, 3),
    squadre: mercato.squadre,
  }
}

/** Il prossimo giorno importante per tutta la Lega, oggi compreso. */
export const prossimaData = (...p: Parameters<typeof prossimeDate>): Prossima | undefined =>
  prossimeDate(...p)[0]

export function prossimeDate(
  calendario: Calendario[],
  sessioni: SessioneMercato[],
  giorno = oggi(),
): Prossima[] {
  const date = [
    ...sessioni.flatMap((s) => [
      { data: s.dal, testo: `apre ${s.nome}` },
      { data: s.al, testo: `ultimo giorno di ${s.nome}` },
    ]),
    ...calendario.flatMap((c) => [
      {
        data: c.dichiarazioni_al && giornoItaliano(c.dichiarazioni_al),
        testo: 'termine delle dichiarazioni estive',
      },
      { data: c.asta_il, testo: 'asta principale' },
      { data: c.contratti_al, testo: 'ultimo giorno per i contratti nuovi' },
      { data: c.clausole_dal, testo: 'si scelgono le clausole rescissorie' },
    ]),
  ].filter((d): d is Prossima => d.data !== null && d.data >= giorno)
  return date.toSorted((a, b) => a.data.localeCompare(b.data))
}
const giornoItaliano = (momento: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date(momento))
