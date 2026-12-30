export type Cella = string | number | boolean | Date | null
export type Foglio = Cella[][]

const MASSIMO = 5_000_000

/** Legge un file Excel o CSV, un elenco di celle per ogni foglio. Tutto resta nel dispositivo. */
export async function leggiFogli(file: Blob): Promise<Foglio[]> {
  if (file.size > MASSIMO) throw new Error('Il file è troppo grande: il massimo è 5 MB.')
  const contenuto = await file.arrayBuffer()
  const inizio = [...new Uint8Array(contenuto, 0, Math.min(4, contenuto.byteLength))]
  // Un .xlsx è un archivio zip; il vecchio .xls e i file con password hanno un altro formato.
  if (inizio[0] === 0xd0 && inizio[1] === 0xcf)
    throw new Error(
      'È un vecchio file .xls o ha una password: aprilo in Excel e salvalo come .xlsx.',
    )
  if (inizio[0] === 0x50 && inizio[1] === 0x4b) {
    // Si scarica solo quando serve: chi non importa file non ne ha bisogno.
    const { default: leggiExcel } = await import('read-excel-file/universal-single-thread')
    try {
      return (await leggiExcel(contenuto)).map((f) => f.data)
    } catch {
      throw new Error('Il file Excel non si apre: forse è rovinato. Scaricalo di nuovo.')
    }
  }
  if (inizio.length === 0 || new Uint8Array(contenuto).includes(0))
    throw new Error('Questo non è un file Excel o CSV.')
  return [leggiCsv(decodifica(contenuto))]
}

function decodifica(contenuto: ArrayBuffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(contenuto)
  } catch {
    return new TextDecoder('windows-1252').decode(contenuto) // i CSV salvati da Excel in italiano
  }
}

export function leggiCsv(testo: string): Foglio {
  const primaRiga = testo.slice(0, testo.search(/[\r\n]|$/))
  const separatore = [';', '\t', ','].find((s) => primaRiga.includes(s)) ?? ';'
  const righe: string[][] = [[]]
  let cella = ''
  let traVirgolette = false
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i]!
    if (traVirgolette) {
      if (c !== '"') cella += c
      else if (testo[i + 1] === '"') cella += testo[++i]!
      else traVirgolette = false
    } else if (c === '"' && cella === '') traVirgolette = true
    else if (c === separatore || c === '\n') {
      righe.at(-1)!.push(cella)
      cella = ''
      if (c === '\n') righe.push([])
    } else if (c !== '\r') cella += c
  }
  righe.at(-1)!.push(cella)
  return righe.map((r) => r.map((c) => c.trim() || null))
}

/** SHA-256 del contenuto: riconosce un file già caricato, anche se ha cambiato nome. */
export async function impronta(file: Blob) {
  const byte = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))
  return Array.from(byte, (b) => b.toString(16).padStart(2, '0')).join('')
}
