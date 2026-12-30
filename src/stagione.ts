import { chiama } from './dati'

export type VoceFase = {
  voce: string
  titolo: string
  chi: 'admin' | 'triumvirato' | 'squadre'
  /** Vero anche per le voci segnate a posto a mano. */
  fatto: boolean
  nota: string | null
  /** Non si può segnare a posto a mano. */
  indispensabile: boolean
  /** Perché il Triumvirato la considera a posto, se l'app non la vede fatta. */
  eccezione: string | null
}
export type Fase = {
  fase: string
  nome: string
  quando: string
  /** Il giorno da cui ha senso occuparsene. */
  dal: string
  chiusa_il: string | null
}
export type DatiStagione = {
  stagione: number
  nome: string
  attuale: string
  fasi: Fase[]
  riapribile: boolean
  /** Vuote per chi non è del Triumvirato né admin. */
  voci: VoceFase[] | null
  effetti: { titolo: string; testo: string }[] | null
}

export const leggiStagione = () => chiama<DatiStagione>('stagione_leggi')

export const segnaVoce = (d: DatiStagione, voce: string, motivo: string | null) =>
  chiama('fase_eccezione', {
    p_stagione: d.stagione,
    p_fase: d.attuale,
    p_voce: voce,
    p_motivo: motivo,
  })
export const chiudiFase = (d: DatiStagione) =>
  chiama('fase_chiudi', { p_stagione: d.stagione, p_fase: d.attuale })
export const riapriFase = (motivo: string) => chiama('fase_riapri', { p_motivo: motivo })

const SESSIONI = { a: '/altro/sessioni', nome: 'Sessioni e date' }
const FILE = { a: '/altro/importazione', nome: 'Importazione file' }
const APPROVAZIONI = { a: '/altro/approvazioni', nome: 'Approvazioni' }
const LEGHE = { a: '/altro/dati-leghe', nome: 'Dati da Leghe' }
const ROSE = { a: '/rose', nome: 'Rose' }
/** Dove si mette a posto ogni voce. */
export const DOVE: Record<string, { a: string; nome: string }> = {
  sessione_estiva: SESSIONI,
  asta_data: SESSIONI,
  dichiarazioni_termine: SESSIONI,
  coppa: SESSIONI,
  asta: SESSIONI,
  contratti_termine: SESSIONI,
  sessione_invernale: SESSIONI,
  mercato_chiuso: SESSIONI,
  clausole_data: SESSIONI,
  fvm_agosto: FILE,
  lista_asta: FILE,
  rose_asta: FILE,
  classifica_gennaio: FILE,
  lista_febbraio: FILE,
  rose_febbraio: FILE,
  classifica_giugno: FILE,
  fvm_giugno: FILE,
  dichiarazioni: APPROVAZIONI,
  trattative: APPROVAZIONI,
  contratti: APPROVAZIONI,
  clausole: APPROVAZIONI,
  richieste: APPROVAZIONI,
  gol_gennaio: LEGHE,
  crediti_gennaio: LEGHE,
  dati_giugno: LEGHE,
  crediti_giugno: LEGHE,
  usciti: ROSE,
  limiti: ROSE,
  condizioni: { a: '/altro/scadenzario', nome: 'Scadenzario' },
  fpf: { a: '/altro/fpf', nome: 'FPF e fattore casa' },
  aste_paganti: { a: '/altro/cassa', nome: 'Cassa in euro' },
  coppe: { a: '/altro/bonus', nome: 'Bonus e rettifiche' },
  nba: { a: '/altro/nba', nome: 'NBA' },
  stagione_nuova: { a: '/altro/parametri', nome: 'Parametri' },
}
