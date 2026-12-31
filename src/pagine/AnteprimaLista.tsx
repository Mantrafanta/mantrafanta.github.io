import { useState } from 'react'
import { Domanda, GiaCaricato, Giocatore, Gruppo, Numero } from '../componenti/Anteprima'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { useAzione, useDati } from '../dati'
import {
  confrontaLista,
  importaLista,
  leggiPerLista,
  type Caso,
  type InApp,
  type Momento,
} from '../importazione/lista'
import type { NellaLista } from '../importazione/riconosci'

type Props = {
  nome: string
  impronta: string
  lista: NellaLista[]
  /** Chiamata dopo il salvataggio, con un riassunto di ciò che è cambiato. */
  fatto: (riassunto: string, conFvm: boolean) => void
}

export function AnteprimaLista({ nome, impronta, lista, fatto }: Props) {
  const [leggi] = useState(() => () => leggiPerLista(impronta))
  const { dati, errore, carica } = useDati(leggi)
  const [risposte, setRisposte] = useState<Record<number, boolean>>({})
  const [momento, setMomento] = useState<Momento | ''>('')
  const [data, setData] = useState('')
  const { attesa, esito, esegui } = useAzione(async () => {})
  if (!dati) return <StatoLettura errore={errore} carica={carica} />

  const { nuovi, modificati, usciti, casi, daSalvare } = confrontaLista(lista, dati.noti, risposte)
  const aperti = casi.filter((c) => risposte[c.id] === undefined).length
  const presenti = dati.noti.filter((g) => g.serie_a !== null).length

  const salva = () =>
    void esegui(async () => {
      await importaLista({
        file: nome,
        impronta,
        giocatori: daSalvare,
        momento: momento || null,
        data: momento ? data : null,
      })
      fatto(
        [
          `Nuovi: ${nuovi.length}, modificati: ${modificati.length}, usciti: ${usciti.length}`,
          momento && `FVM di ${momento} salvato`,
        ]
          .filter(Boolean)
          .join('. '),
        momento !== '',
      )
      return {}
    })

  return (
    <>
      <GiaCaricato caricato={dati.giaCaricato} />
      {usciti.length > presenti / 4 && (
        <Avviso titolo="Escono molti giocatori">
          {usciti.length} su {presenti}: controlla che il file sia completo e della stagione giusta.
        </Avviso>
      )}
      <dl className="numeri">
        <Numero titolo="Nuovi" valore={nuovi.length} />
        <Numero titolo="Modificati" valore={modificati.length} />
        <Numero titolo="Usciti" valore={usciti.length} />
      </dl>

      {casi.length > 0 && (
        <section>
          <h2>Da verificare</h2>
          <ul className="righe">
            {casi.map((c) => (
              <Dubbio
                key={c.id}
                caso={c}
                risposta={risposte[c.id]}
                rispondi={(r) => setRisposte({ ...risposte, [c.id]: r })}
              />
            ))}
          </ul>
        </section>
      )}

      {nuovi.length + modificati.length + usciti.length > 0 && (
        <section>
          <h2>Che cosa cambia nell'app</h2>
          <ul className="righe">
            <Gruppo titolo="Nuovi" quanti={nuovi.length}>
              {nuovi.map((g) => (
                <Giocatore key={g.id} nome={g.nome} nota={descrivi(g)} />
              ))}
            </Gruppo>
            <Gruppo titolo="Modificati" quanti={modificati.length}>
              {modificati.map((g) => (
                <Giocatore key={g.id} nome={g.nome} nota={g.cambi.join(', ')} />
              ))}
            </Gruppo>
            <Gruppo titolo="Usciti dalla lista" quanti={usciti.length}>
              {usciti
                .toSorted((a, b) => Number(dati.inRosa.has(b.id)) - Number(dati.inRosa.has(a.id)))
                .map((g) => (
                  <Giocatore
                    key={g.id}
                    nome={g.nome}
                    nota={dati.inRosa.has(g.id) ? 'In rosa: ci resta' : descrivi(g)}
                  />
                ))}
            </Gruppo>
          </ul>
        </section>
      )}

      <form
        className="conferma"
        onSubmit={(e) => {
          e.preventDefault()
          salva()
        }}
      >
        <Campo
          etichetta="Vuoi salvare anche il FVM?"
          nota="Serve solo a giugno e prima dell'asta di agosto. Una volta salvato non cambia più."
        >
          {(comuni) => (
            <select
              {...comuni}
              value={momento}
              onChange={(e) => setMomento(e.target.value as Momento | '')}
            >
              <option value="">No, aggiorna solo i giocatori</option>
              <option value="giugno">Sì, è il FVM di giugno</option>
              <option value="agosto">Sì, è il FVM di agosto</option>
            </select>
          )}
        </Campo>
        {momento && (
          <Campo
            etichetta="Data del FVM"
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
            required
          />
        )}
        {momento === 'giugno' && (
          <p className="nota">
            Contratti e U21 prendono questo FVM come nuovo valore, tranne chi ha il contratto in
            scadenza. Vale solo nell'app: su Leghe non si cambia niente.
          </p>
        )}
        <MostraEsito esito={esito} />
        <button className="pulsante largo" disabled={attesa || aperti > 0}>
          {attesa
            ? 'Un momento…'
            : aperti > 0
              ? `Conferma: prima risolvi ${aperti === 1 ? '1 caso' : `${aperti} casi`}`
              : 'Conferma e salva'}
        </button>
        <small className="nota">Finché non confermi, non cambia nulla.</small>
      </form>
    </>
  )
}

const descrivi = (g: InApp | NellaLista) =>
  [g.ruoli.join('/'), g.serie_a ?? 'fuori dalla Serie A'].join(' · ')

function Dubbio(p: {
  caso: Caso
  risposta: boolean | undefined
  rispondi: (accetta: boolean) => void
}) {
  const { nelFile, nellApp } = p.caso
  const stessoId = nelFile.id === nellApp.id
  // La domanda è la stessa, ma accettare la riga vuol dire l'opposto: con lo stesso id
  // aggiorna chi c'è già, con un altro id aggiunge una seconda persona.
  const scelte = stessoId
    ? [
        { testo: 'Sì, aggiorna', valore: true },
        { testo: 'No, lascia com’è', valore: false },
      ]
    : [
        { testo: 'Sì, non aggiungerlo', valore: false },
        { testo: 'No, sono due persone', valore: true },
      ]
  return (
    <Domanda
      titolo="È la stessa persona?"
      nota={p.caso.perche}
      di={nelFile.nome}
      scelte={scelte}
      risposta={p.risposta}
      rispondi={p.rispondi}
    >
      <p>
        Nel file: {nelFile.nome}, {descrivi(nelFile)}, id {nelFile.id}
        <br />
        Nell'app: {nellApp.nome}, {descrivi(nellApp)}, id {nellApp.id}
      </p>
    </Domanda>
  )
}
