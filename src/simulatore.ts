import { leggiCalendario, dichiarazioniAperte } from './calendario'
import { chiama } from './dati'
import {
  ammessi,
  contaScelte,
  creaDichiarazione,
  leggiEstiva,
  leggiRegole,
  salvaDichiarazione,
  type Candidato,
  type Come,
  type Regole,
} from './dichiarazioni'
import { leggiRose, type Squadra } from './rose'
import { contaSlot } from './slot'

/** In più, dice chi non può avere un contratto nuovo. */
export type Simulabile = Candidato & { contratto_no: boolean }
export type DatiSimulatore = {
  stagione: number
  nome: string
  asta: string
  /** Falso se il Triumvirato non ha ancora deciso il giorno: si conta il 31 agosto. */
  fissata: boolean
  candidati: Simulabile[]
  regole: Regole
  coppa: boolean
  oggi: Squadra
  /** Vero se le scelte si possono portare subito nella dichiarazione. */
  aperte: boolean
}
export async function leggiSimulatore(squadra: number): Promise<DatiSimulatore> {
  const [dati, calendario, rose] = await Promise.all([
    chiama<Omit<DatiSimulatore, 'regole' | 'coppa' | 'oggi' | 'aperte'>>('simulatore_leggi'),
    leggiCalendario(),
    leggiRose(),
  ])
  return {
    ...dati,
    regole: await leggiRegole(dati.stagione),
    coppa: calendario.find((s) => s.anno === dati.stagione)?.coppa === squadra,
    oggi: rose.squadre.find((s) => s.id === squadra)!,
    aperte: dichiarazioniAperte(calendario)?.anno === dati.stagione,
  }
}

/** Per ogni giocatore perché resta e, se si vuole, il contratto da chiedere dopo l'asta. */
export type Prova = { come: Record<number, Come>; contratti: Record<number, 2 | 3> }
export const VUOTA: Prova = { come: {}, contratti: {} }

/** Le scelte restano su questo dispositivo, divise per squadra e stagione. */
const chiave = (squadra: number, stagione: number) => `simulatore-${squadra}-${stagione}`
export function leggiProva(squadra: number, d: DatiSimulatore): Prova {
  try {
    const p = JSON.parse(
      localStorage.getItem(chiave(squadra, d.stagione)) ?? '{}',
    ) as Partial<Prova>
    return valida({ come: p.come ?? {}, contratti: p.contratti ?? {} }, d.candidati)
  } catch {
    return VUOTA
  }
}
export function salvaProva(squadra: number, stagione: number, p: Prova) {
  try {
    localStorage.setItem(chiave(squadra, stagione), JSON.stringify(p))
  } catch {
    // Senza spazio o in navigazione privata la prova vale finché la pagina è aperta.
  }
}
/** Nel frattempo la rosa può essere cambiata: restano solo le scelte ancora possibili. */
export function valida(p: Prova, candidati: Simulabile[]): Prova {
  const pulita: Prova = { come: {}, contratti: {} }
  for (const c of candidati) {
    const come = p.come[c.giocatore]
    if (!come || !ammessi(c).includes(come)) continue
    pulita.come[c.giocatore] = come
    const anni = p.contratti[c.giocatore]
    if (!c.contratto_no && (anni === 2 || anni === 3)) pulita.contratti[c.giocatore] = anni
  }
  return pulita
}

export function calcola(d: Pick<DatiSimulatore, 'regole' | 'candidati' | 'coppa'>, p: Prova) {
  const slot = contaScelte(d.regole, d.candidati, p.come, d.coppa)
  const restano = d.candidati.filter((c) => c.contratto_anni || p.come[c.giocatore])
  const confermati = restano.filter((c) => p.come[c.giocatore] === 'conferma')
  const durata = (c: Simulabile) => c.contratto_anni ?? p.contratti[c.giocatore] ?? 0
  // I contratti nuovi si chiedono dopo l'asta: hanno i loro limiti, a parte dagli 8+3.
  const contratti = contaSlot(d.regole, {
    triennali: restano.filter((c) => durata(c) >= 3).length,
    biennali: restano.filter((c) => durata(c) === 1 || durata(c) === 2).length,
    conferme: 0,
    estivi: 0,
    u21: 0,
  })
  return {
    slot,
    restano: restano.length,
    /** Il prezzo di chi resta: è il valore della rosa prima degli acquisti all'asta. */
    valore: restano.reduce((somma, c) => somma + c.prezzo, 0),
    conferme: confermati.length,
    costo: confermati.reduce((somma, c) => somma + (c.conferma ?? 0), 0),
    contratti: contratti.contratti,
    problemi: [...new Set([...slot.problemi, ...contratti.problemi])],
  }
}

/** Porta le scelte nella bozza della dichiarazione, dove si possono ancora cambiare. */
export async function usaPerDichiarazione(squadra: number, p: Prova) {
  let bozza = (await leggiEstiva(squadra))?.dichiarazione
  if (!bozza) {
    await creaDichiarazione()
    bozza = (await leggiEstiva(squadra))?.dichiarazione
  }
  if (bozza?.stato !== 'bozza')
    throw new Error('La dichiarazione è già stata inviata: per cambiarla ritirala da lì.')
  await salvaDichiarazione(bozza.id, { obiettivo: bozza.obiettivo, come: p.come })
}
