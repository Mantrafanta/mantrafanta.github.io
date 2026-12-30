import { createContext, useContext } from 'react'
import { chiama, spiega } from './dati'
import { supabase } from './supabase'

/** Fondo, disegno e fascia scura con la scritta. */
export type Colori = readonly [fondo: string, segno: string, fascia: string]
export type StemmaCaricato = { immagine: string; colori: Colori }
export type Stemmi = ReadonlyMap<number, StemmaCaricato>

/** Gli stemmi caricati dalle squadre; per le altre vale quello disegnato dall'app. */
export const ContestoStemmi = createContext<{ stemmi: Stemmi; ricarica: () => Promise<void> }>({
  stemmi: new Map(),
  ricarica: async () => {},
})
export const useStemmi = () => useContext(ContestoStemmi)

type Copie = Record<string, { quando: string; immagine: string }>
const CHIAVE = 'stemmi'

function leggiCopie(): Copie {
  try {
    return (JSON.parse(localStorage.getItem(CHIAVE) ?? '{}') ?? {}) as Copie
  } catch {
    return {}
  }
}

/** Un'immagine si scarica una volta sola: resta sul dispositivo finché la squadra non la cambia. */
export async function leggiStemmi(): Promise<Stemmi> {
  const { data, error } = await supabase
    .from('stemmi')
    .select('squadra, quando, colori')
    .overrideTypes<{ squadra: number; quando: string; colori: Colori }[], { merge: false }>()
  if (error) throw new Error(spiega(error))
  const prima = leggiCopie()
  const voci = await Promise.all(
    data.map(async ({ squadra, quando, colori }) => {
      const copia = prima[squadra]
      const immagine =
        copia?.quando === quando
          ? copia.immagine
          : await chiama<string | null>('stemma_leggi', { p_squadra: squadra })
      return { squadra, quando, colori, immagine }
    }),
  )
  // Uno stemma tolto proprio adesso non ha più l'immagine.
  const presenti = voci.filter((v): v is typeof v & { immagine: string } => !!v.immagine)
  try {
    const copie: Copie = Object.fromEntries(
      presenti.map(({ squadra, quando, immagine }) => [squadra, { quando, immagine }]),
    )
    localStorage.setItem(CHIAVE, JSON.stringify(copie))
  } catch {
    // Memoria piena o bloccata: si riscaricano la prossima volta.
  }
  return new Map(
    presenti.map((v) => [
      v.squadra,
      { immagine: `data:image/png;base64,${v.immagine}`, colori: v.colori },
    ]),
  )
}

export const togliStemma = (squadra: number) => chiama('stemma_togli', { p_squadra: squadra })
export async function salvaStemma(squadra: number, file: File) {
  const { immagine, colori } = await prepara(file)
  await chiama('stemma_salva', { p_squadra: squadra, p_immagine: immagine, p_colori: colori })
}

/** 90 KB, in base64: come il limite del database. */
const LUNGHEZZA = 122_880

/** Toglie sfondo bianco e margini, poi riduce. PNG, perché uno stemma non è quadrato. */
async function prepara(file: File) {
  const originale = await createImageBitmap(file).catch(() => {
    throw new Error('Non riesco ad aprire questo file: serve un’immagine.')
  })
  const scala = Math.min(1, 640 / Math.max(originale.width, originale.height))
  const larghezza = Math.max(1, Math.round(originale.width * scala))
  const altezza = Math.max(1, Math.round(originale.height * scala))
  const [tela, disegno] = nuovaTela(larghezza, altezza)
  disegno.drawImage(originale, 0, 0, larghezza, altezza)
  const punti = disegno.getImageData(0, 0, larghezza, altezza)
  togliSfondo(punti.data, larghezza, altezza)
  const r = riquadro(punti.data, larghezza, altezza)
  if (!r) throw new Error('Questa immagine è vuota: provane un’altra.')
  disegno.putImageData(punti, 0, 0)
  const colori = coloriDi(punti.data)
  for (const lato of [192, 160, 128, 96]) {
    const s = Math.min(1, lato / Math.max(r.larghezza, r.altezza))
    const l = Math.max(1, Math.round(r.larghezza * s))
    const a = Math.max(1, Math.round(r.altezza * s))
    const [piccola, d] = nuovaTela(l, a)
    d.imageSmoothingQuality = 'high'
    d.drawImage(tela, r.x, r.y, r.larghezza, r.altezza, 0, 0, l, a)
    const immagine = piccola.toDataURL('image/png').split(',')[1] ?? ''
    if (immagine.length > 0 && immagine.length <= LUNGHEZZA) return { immagine, colori }
  }
  throw new Error('Questa immagine è troppo grande: provane un’altra.')
}

function nuovaTela(larghezza: number, altezza: number) {
  const tela = document.createElement('canvas')
  tela.width = larghezza
  tela.height = altezza
  return [tela, tela.getContext('2d')!] as const
}

type Punti = Uint8ClampedArray

/** Se i quattro angoli sono bianchi, il bianco che tocca il bordo diventa trasparente. Quello interno resta. */
export function togliSfondo(p: Punti, larghezza: number, altezza: number) {
  const bianco = (i: number) =>
    p[i * 4 + 3]! > 0 && Math.min(p[i * 4]!, p[i * 4 + 1]!, p[i * 4 + 2]!) >= 238
  const fine = larghezza * altezza - 1
  if (![0, larghezza - 1, fine - larghezza + 1, fine].every(bianco)) return
  const visti = new Uint8Array(larghezza * altezza)
  const coda: number[] = []
  const visita = (i: number) => {
    if (visti[i] || !bianco(i)) return
    visti[i] = 1
    coda.push(i)
  }
  for (let x = 0; x < larghezza; x++) {
    visita(x)
    visita(fine - x)
  }
  for (let y = 0; y < altezza; y++) {
    visita(y * larghezza)
    visita(y * larghezza + larghezza - 1)
  }
  for (let i = coda.pop(); i !== undefined; i = coda.pop()) {
    p[i * 4 + 3] = 0
    const x = i % larghezza
    if (x > 0) visita(i - 1)
    if (x < larghezza - 1) visita(i + 1)
    if (i >= larghezza) visita(i - larghezza)
    if (i + larghezza <= fine) visita(i + larghezza)
  }
}

/** La parte che si vede, senza i margini trasparenti. */
export function riquadro(p: Punti, larghezza: number, altezza: number) {
  let [x1, y1, x2, y2] = [larghezza, altezza, -1, -1]
  for (let y = 0; y < altezza; y++)
    for (let x = 0; x < larghezza; x++)
      if (p[(y * larghezza + x) * 4 + 3]! > 16) {
        x1 = Math.min(x1, x)
        x2 = Math.max(x2, x)
        y1 = Math.min(y1, y)
        y2 = Math.max(y2, y)
      }
  return x2 < 0 ? undefined : { x: x1, y: y1, larghezza: x2 - x1 + 1, altezza: y2 - y1 + 1 }
}

type Rgb = readonly [number, number, number]
const esadecimale = (c: Rgb) =>
  `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
/** Come la definisce il contrasto WCAG. */
const luminanza = (c: Rgb) => {
  const [r, g, b] = c.map((v) =>
    v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** I due colori più presenti e ben diversi tra loro, e il più scuro dei due reso adatto a una scritta bianca. */
export function coloriDi(p: Punti): Colori {
  const gruppi = new Map<number, [quanti: number, r: number, g: number, b: number]>()
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3]! < 200) continue
    const chiave = ((p[i]! >> 5) << 6) | ((p[i + 1]! >> 5) << 3) | (p[i + 2]! >> 5)
    const g = gruppi.get(chiave) ?? [0, 0, 0, 0]
    gruppi.set(chiave, [g[0] + 1, g[1] + p[i]!, g[2] + p[i + 1]!, g[3] + p[i + 2]!])
  }
  const presenti = [...gruppi.values()]
    .toSorted((a, b) => b[0] - a[0])
    .map(([n, r, g, b]): Rgb => [r / n, g / n, b / n])
  const primo: Rgb = presenti[0] ?? [124, 138, 130]
  const secondo: Rgb =
    presenti.find((c) => Math.hypot(...c.map((v, i) => v - primo[i]!)) > 110) ??
    (luminanza(primo) > 0.4 ? [27, 31, 36] : [255, 255, 255])
  let scuro = luminanza(primo) <= luminanza(secondo) ? primo : secondo
  // Contrasto con il bianco di almeno 5,5.
  while (1.05 / (luminanza(scuro) + 0.05) < 5.5) scuro = scuro.map((v) => v * 0.9) as unknown as Rgb
  return [esadecimale(primo), esadecimale(secondo), esadecimale(scuro)]
}
