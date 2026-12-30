import { useState } from 'react'
import { Domanda, GiaCaricato, Giocatore, Gruppo, Numero } from '../componenti/Anteprima'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { useAzione, useDati } from '../dati'
import type { SquadraNelFile } from '../importazione/riconosci'
import { confrontaRose, importaRose, leggiPerRose, type Caso } from '../importazione/rose'

type Props = {
  nome: string
  impronta: string
  rose: SquadraNelFile[]
  /** Chiamata dopo il salvataggio, con un riassunto di ciò che è cambiato. */
  fatto: (riassunto: string) => void
}

export function AnteprimaRose({ nome, impronta, rose, fatto }: Props) {
  const [leggi] = useState(() => () => leggiPerRose(impronta))
  const { dati, errore, carica } = useDati(leggi)
  const [risposte, setRisposte] = useState<Record<string, number>>({})
  const [data, setData] = useState('')
  const { attesa, esito, esegui } = useAzione(async () => {})
  if (!dati) return <StatoLettura errore={errore} carica={carica} />

  const { errori, uguali, acquisti, prezzi, casi, altrove } = confrontaRose(rose, dati, risposte)
  const aperti = casi.filter((c) => !(c.chiave in risposte)).length
  const daSalvare = acquisti.length + prezzi.length
  const differenze =
    acquisti.length + casi.filter((c) => c.tipo === 'prezzo').length + altrove.length

  const salva = () =>
    void esegui(async () => {
      await importaRose({
        file: nome,
        impronta,
        data: acquisti.length > 0 ? data : null,
        acquisti,
        prezzi,
      })
      fatto(`Acquisti: ${acquisti.length}, prezzi corretti: ${prezzi.length}`)
      return {}
    })

  return (
    <>
      <GiaCaricato caricato={dati.giaCaricato} />
      {errori.length > 0 && (
        <Avviso tono="errore" titolo="Prima di continuare">
          <ul className="istruzioni">
            {errori.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Avviso>
      )}
      <dl className="numeri">
        <Numero titolo="Uguali" valore={uguali} />
        <Numero titolo="Differenze" valore={differenze} />
        <Numero titolo="Da verificare" valore={aperti} />
      </dl>

      {casi.length > 0 && (
        <section>
          <h2>Da verificare</h2>
          <ul className="righe">
            {casi.map((c) => (
              <Dubbio
                key={c.chiave}
                caso={c}
                risposta={risposte[c.chiave]}
                rispondi={(r) => setRisposte({ ...risposte, [c.chiave]: r })}
              />
            ))}
          </ul>
        </section>
      )}

      {acquisti.length > 0 && (
        <section>
          <h2>Da salvare</h2>
          <ul className="righe">
            <Gruppo titolo="Acquisti" quanti={acquisti.length}>
              {acquisti.map((a) => (
                <Giocatore
                  key={a.giocatore}
                  nome={a.nome}
                  nota={`${a.squadra.nome}, costo ${a.prezzo}`}
                />
              ))}
            </Gruppo>
          </ul>
        </section>
      )}

      {altrove.length > 0 && (
        <section>
          <h2>Da registrare a parte</h2>
          <p className="nota-pagina">
            Trattative, prestiti e svincoli non si salvano da questo file: le rose dell'app restano
            come sono.
          </p>
          <ul className="righe">
            {altrove.map((d) => (
              <Giocatore key={d.chiave} nome={d.nome} nota={d.nota} />
            ))}
          </ul>
        </section>
      )}

      {errori.length === 0 && differenze + aperti === 0 && (
        <Avviso tono="ok" titolo="Le rose dell'app coincidono con il file" />
      )}

      {(daSalvare > 0 || aperti > 0) && (
        <form
          className="conferma"
          onSubmit={(e) => {
            e.preventDefault()
            salva()
          }}
        >
          {acquisti.length > 0 && (
            <Campo
              etichetta="Data degli acquisti"
              nota="Il giorno dell'asta o della chiusura del mercato online."
              type="date"
              value={data}
              onChange={(e) => setData(e.target.value)}
              required
            />
          )}
          <MostraEsito esito={esito} />
          <button
            className="pulsante largo"
            disabled={attesa || aperti > 0 || errori.length > 0 || daSalvare === 0}
          >
            {attesa
              ? 'Un momento…'
              : errori.length > 0
                ? 'Conferma: prima risolvi gli errori'
                : aperti > 0
                  ? `Conferma: prima risolvi ${aperti === 1 ? '1 caso' : `${aperti} casi`}`
                  : 'Conferma e salva'}
          </button>
          <small className="nota">
            Finché non confermi, non cambia nulla. I contratti restano quelli dell'app.
          </small>
        </form>
      )}
    </>
  )
}

function Dubbio(p: {
  caso: Caso
  risposta: number | undefined
  rispondi: (valore: number) => void
}) {
  const { caso: c, risposta, rispondi } = p
  const comuni = { di: c.nome, risposta, rispondi }
  switch (c.tipo) {
    case 'chi_e':
      return (
        <Domanda
          {...comuni}
          titolo={`Chi è ${c.nome}?`}
          nota={`Nel file è in ${c.squadra}. Se non è tra questi, carica prima la lista calciatori.`}
          scelte={c.candidati.map((g) => ({
            testo: [g.nome, g.ruoli.join('/'), g.serie_a].filter(Boolean).join(', '),
            valore: g.id,
          }))}
        />
      )
    case 'di_chi':
      return (
        <Domanda
          {...comuni}
          titolo={`Di chi è ${c.nome}?`}
          nota="Nel file è in più squadre: di solito è di chi lo ha pagato, e l'altra lo ha in prestito."
          scelte={c.offerte.map((o) => ({
            testo: `${o.squadra.nome}, costo ${o.costo}`,
            valore: o.squadra.id,
          }))}
        />
      )
    case 'prezzo':
      return (
        <Domanda
          {...comuni}
          titolo={`Quanto è costato ${c.nome}?`}
          nota={`${c.squadra}: il prezzo del file è diverso`}
          scelte={[
            { testo: `${c.nellApp}, come nell'app`, valore: c.nellApp },
            { testo: `${c.nelFile}, come nel file`, valore: c.nelFile },
          ]}
        />
      )
  }
}
