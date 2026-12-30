import { useState } from 'react'
import { Errori, GiaCaricato, Giocatore, Numero } from '../componenti/Anteprima'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { useAzione, useDati } from '../dati'
import {
  controllaClassifica,
  importaClassifica,
  leggiPerClassifica,
  type Momento,
} from '../importazione/classifica'
import type { InClassifica } from '../importazione/riconosci'

type Props = {
  nome: string
  impronta: string
  classifica: InClassifica[]
  /** Da sapere prima di confermare. */
  avviso?: string
  /** Chiamata dopo il salvataggio, con un riassunto di ciò che è cambiato. */
  fatto: (riassunto: string) => void
}

export function AnteprimaClassifica({ nome, impronta, classifica, avviso, fatto }: Props) {
  const [leggi] = useState(() => () => leggiPerClassifica(impronta))
  const { dati, errore, carica } = useDati(leggi)
  const [scelto, setScelto] = useState<Momento>()
  const { attesa, esito, esegui } = useAzione(async () => {})
  if (!dati) return <StatoLettura errore={errore} carica={carica} />

  const { errori, giocate, finita, righe } = controllaClassifica(classifica, dati)
  const momento = scelto ?? (finita ? 'giugno' : 'gennaio')

  const salva = () =>
    void esegui(async () => {
      await importaClassifica({ file: nome, impronta, momento, righe })
      fatto(`Classifica di ${momento}, ${giocate} giornate`)
      return {}
    })

  return (
    <>
      <GiaCaricato caricato={dati.giaCaricato} />
      <Errori errori={errori} />
      {avviso && (
        <Avviso tono="info" titolo="Ricavata dal calendario">
          {avviso}
        </Avviso>
      )}
      <dl className="numeri">
        <Numero titolo="Squadre" valore={righe.length} />
        <Numero titolo="Giornate" valore={giocate} />
        <Numero titolo="Gol" valore={righe.reduce((t, r) => t + r.gol, 0)} />
      </dl>
      <section>
        <h2>Che cosa si salva</h2>
        <ul className="righe">
          {righe.map((r) => (
            <Giocatore
              key={r.squadra}
              nome={`${r.posizione}. ${r.nome}`}
              nota={`Gol ${r.gol}, pareggi ${r.pareggiate}, sconfitte ${r.perse}`}
            />
          ))}
        </ul>
      </section>
      <form
        className="conferma"
        onSubmit={(e) => {
          e.preventDefault()
          salva()
        }}
      >
        <Campo
          etichetta="Quale classifica è?"
          nota={
            finita
              ? 'Il campionato è finito.'
              : `Quella di giugno si carica a campionato finito: ora sono ${giocate} giornate su ${dati.giornate}.`
          }
        >
          {(comuni) => (
            <select
              {...comuni}
              value={momento}
              onChange={(e) => setScelto(e.target.value as Momento)}
            >
              <option value="gennaio">Gennaio, per i gol della prima parte</option>
              <option value="giugno" disabled={!finita}>
                Giugno, a campionato finito
              </option>
            </select>
          )}
        </Campo>
        <MostraEsito esito={esito} />
        <button className="pulsante largo" disabled={attesa || errori.length > 0}>
          {attesa
            ? 'Un momento…'
            : errori.length > 0
              ? 'Conferma: prima risolvi gli errori'
              : 'Conferma e salva'}
        </button>
        <small className="nota">
          Salvare la classifica non assegna crediti: li confermerà il Triumvirato.
        </small>
      </form>
    </>
  )
}
