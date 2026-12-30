import { useState } from 'react'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { classificaDa, giornateComplete, type Partita } from '../importazione/calendario'
import { AnteprimaClassifica } from './AnteprimaClassifica'

type Props = {
  nome: string
  impronta: string
  partite: Partita[]
  perGiornata: number
  fatto: (riassunto: string) => void
}

/** I gol fino a una giornata scelta: serve se la classifica scaricata è già andata oltre. */
export function AnteprimaCalendario({ partite, perGiornata, ...comuni }: Props) {
  const complete = giornateComplete(partite, perGiornata)
  const [giornata, setGiornata] = useState(complete)
  if (complete === 0)
    return (
      <Avviso tono="errore" titolo="Il campionato non è ancora iniziato">
        Nel calendario non c’è una giornata con tutti i risultati.
      </Avviso>
    )
  return (
    <>
      <Campo
        etichetta="Fino a quale giornata della Lega?"
        nota="Per i gol di gennaio, l’ultima giocata prima di gennaio."
      >
        {(campo) => (
          <select {...campo} value={giornata} onChange={(e) => setGiornata(Number(e.target.value))}>
            {Array.from({ length: complete }, (_, i) => complete - i).map((n) => (
              <option key={n} value={n}>
                {n}ª giornata
              </option>
            ))}
          </select>
        )}
      </Campo>
      <AnteprimaClassifica
        key={giornata}
        {...comuni}
        classifica={classificaDa(partite, giornata)}
        avviso="Le posizioni sono calcolate dai risultati: a pari punti possono essere diverse da quelle di Leghe. Per giugno è meglio il file Classifica."
      />
    </>
  )
}
