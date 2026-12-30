import { leggiCalendario, type Calendario } from './calendario'
import { chiama, spiega } from './dati'
import { leggiRichieste, type Dichiarazione } from './dichiarazioni'
import { oggi } from './prestiti'
import { leggiSessioni, situazione } from './sessioni'
import { supabase } from './supabase'

/** Un giocatore di proprietà e quanto varrebbe la sua clausola. */
export type Sceglibile = {
  giocatore: number
  nome: string
  ruoli: string[]
  serie_a: string | null
  fvm: number | null
  /** Vuoto se ad agosto non aveva un FVM: non si può scegliere. */
  importo: number | null
}
export type Clausola = { giocatore: number; nome: string; importo: number }
export type DatiClausole = {
  /** La stagione per cui oggi si scelgono; vuota se non è il periodo. */
  aperta: Calendario | undefined
  quante: number
  sceglibili: Sceglibile[]
  /** La scelta della propria squadra che aspetta il Triumvirato, o l'ultima se è stata respinta. */
  sospesa: Dichiarazione | undefined
  /** Le clausole valide di ogni squadra. Chi ha cambiato squadra non ne ha più. */
  lega: { squadra: number; nome: string; clausole: Clausola[] }[]
  mercatoAperto: boolean
}

/** Il 1° luglio le clausole di una stagione decadono. */
const valide = (stagione: number, giorno: string) => giorno <= `${stagione + 1}-06-30`
export const clausoleAperte = (c: Calendario[], giorno = oggi()) =>
  c.find((s) => s.clausole_dal && s.clausole_dal <= giorno && valide(s.anno, giorno))

export async function leggiClausole(squadra: number | undefined): Promise<DatiClausole> {
  const [calendario, richieste, squadre, rose, parametri, sessioni] = await Promise.all([
    leggiCalendario(),
    leggiRichieste('clausole'),
    supabase.from('squadre').select('id, nome').order('nome'),
    supabase
      .from('rose')
      .select('giocatore, proprietaria')
      .overrideTypes<{ giocatore: number; proprietaria: number }[], { merge: false }>(),
    supabase.from('parametri').select('stagione, valore').eq('chiave', 'clausole_per_squadra'),
    leggiSessioni(),
  ])
  const errore = squadre.error ?? rose.error ?? parametri.error
  if (errore) throw new Error(spiega(errore))
  const aperta = clausoleAperte(calendario)
  const sceglibili = aperta && squadra ? await chiama<Sceglibile[]>('clausole_giocatori') : []
  const di = new Map(rose.data!.map((g) => [g.giocatore, g.proprietaria]))
  const mie = richieste.filter((d) => d.squadra === squadra && valide(d.stagione, oggi()))
  return {
    aperta,
    quante: (parametri.data!.find((p) => p.stagione === aperta?.anno)?.valore as number) ?? 3,
    sceglibili,
    sospesa: mie[0]?.stato === 'approvata' ? undefined : mie[0],
    lega: squadre.data!.map((s) => ({
      squadra: s.id as number,
      nome: s.nome as string,
      clausole:
        richieste
          .find((d) => d.squadra === s.id && d.stato === 'approvata' && valide(d.stagione, oggi()))
          ?.giocatori.filter((g) => di.get(g.giocatore) === s.id)
          .map((g) => ({ giocatore: g.giocatore, nome: g.nome, importo: g.importo! })) ?? [],
    })),
    mercatoAperto: !!situazione(sessioni).aperta,
  }
}

export const dichiaraClausole = (giocatori: number[]) =>
  chiama<number>('clausole_dichiara', { p_giocatori: giocatori })
