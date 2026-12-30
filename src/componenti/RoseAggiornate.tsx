import { dataEstesa } from '../formato'

export function RoseAggiornate({ il }: { il: string | null }) {
  if (!il) return null
  return <p className="sottotitolo">Rose caricate il {dataEstesa(il)}</p>
}
