// Lettere che la scomposizione degli accenti non tocca.
const ALTRE: Record<string, string> = {
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ı: 'i',
  ð: 'd',
  þ: 'th',
}

/** Come interno.normalizza nel database: accenti, maiuscole, apostrofi e punti non contano. */
export const normalizza = (testo: string) =>
  testo
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[øłđßæœıðþ]/g, (c) => ALTRE[c]!)
    .replace(/['’‘`´.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Ogni parola scritta deve comparire, in qualsiasi ordine. */
export function corrisponde(nome: string, cercato: string) {
  const n = normalizza(nome)
  return normalizza(cercato)
    .split(' ')
    .every((parola) => n.includes(parola))
}
