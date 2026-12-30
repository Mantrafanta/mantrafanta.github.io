import { chiama } from './dati'

export type Allegato = { id: number; autore: string; quando: string; chi: string | null }
export const MASSIMO = 3
/** 300 KB, in base64: gli allegati stanno nel database e in ogni backup. */
const LUNGHEZZA = 400_000

export const aggiungiAllegato = async (trattativa: number, file: File) =>
  chiama<number>('allegato_aggiungi', {
    p_trattativa: trattativa,
    p_immagine: await riduci(file),
  })
export const eliminaAllegato = (id: number) => chiama('allegato_elimina', { p_allegato: id })
/** L'indirizzo da dare a un'immagine. */
export async function apriAllegato(id: number) {
  const immagine = await chiama<string | null>('allegato_leggi', { p_allegato: id })
  if (!immagine) throw new Error('Questo allegato non c’è più.')
  return `data:image/jpeg;base64,${immagine}`
}

/** Sempre JPEG, abbastanza grande da leggere un messaggio. Così si perde anche il luogo della foto. */
async function riduci(file: File) {
  const immagine = await createImageBitmap(file).catch(() => {
    throw new Error('Non riesco ad aprire questo file: serve un’immagine.')
  })
  for (const [lato, qualita] of [
    [1600, 0.8],
    [1400, 0.65],
    [1100, 0.55],
    [800, 0.5],
  ] as const) {
    const scala = Math.min(1, lato / Math.max(immagine.width, immagine.height))
    const tela = document.createElement('canvas')
    tela.width = Math.round(immagine.width * scala)
    tela.height = Math.round(immagine.height * scala)
    const disegno = tela.getContext('2d')!
    // Il JPEG non ha trasparenza: senza sfondo diventerebbe nera.
    disegno.fillStyle = '#fff'
    disegno.fillRect(0, 0, tela.width, tela.height)
    disegno.drawImage(immagine, 0, 0, tela.width, tela.height)
    const testo = tela.toDataURL('image/jpeg', qualita).split(',')[1] ?? ''
    if (testo.length > 0 && testo.length <= LUNGHEZZA) return testo
  }
  throw new Error('Questa immagine è troppo grande: ritagliala e riprova.')
}
