import { Numeri } from './Numeri'

/** Quanti ne sono usati su quanti se ne possono usare. */
export function NumeriSlot({ voci }: { voci: [nome: string, usati: number, massimo: number][] }) {
  return (
    <Numeri
      voci={voci.map(([nome, usati, massimo]) => ({
        nome,
        valore: `${usati}/${massimo}`,
        parte: massimo > 0 ? usati / massimo : 0,
        tono: usati > massimo ? 'errore' : 'ok',
      }))}
    />
  )
}
