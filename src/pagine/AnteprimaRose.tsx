import { useState } from 'react'
import { Domanda, Errori, GiaCaricato, Giocatore, Gruppo, Numero } from '../componenti/Anteprima'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { DatePrestito } from '../componenti/DatePrestito'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { useAzione, useDati } from '../dati'
import type { SquadraNelFile } from '../importazione/riconosci'
import {
  confrontaRose,
  giornoAcquisti,
  importaRose,
  leggiPerRose,
  NO,
  SI,
  type Caso,
} from '../importazione/rose'
import { periodoStandard, type Periodo } from '../prestiti'

type Props = {
  nome: string
  impronta: string
  rose: SquadraNelFile[]
  /** Gli id nella lista calciatori, se le rose vengono da lì. */
  presenti?: number[]
  /** Chiamata dopo il salvataggio, con un riassunto di ciò che è cambiato. */
  fatto: (riassunto: string) => void
}

export function AnteprimaRose({ nome, impronta, rose, presenti, fatto }: Props) {
  const [leggi] = useState(() => () => leggiPerRose(impronta))
  const { dati, errore, carica } = useDati(leggi)
  const [risposte, setRisposte] = useState<Record<string, number>>({})
  const [data, setData] = useState<string>()
  const [periodi, setPeriodi] = useState<Record<string, Periodo>>({})
  const { attesa, esito, esegui } = useAzione(async () => {})
  if (!dati) return <StatoLettura errore={errore} carica={carica} />

  const { errori, uguali, acquisti, uscite, prezzi, daRiportare, prestiti, casi, altrove } =
    confrontaRose(rose, dati, risposte, presenti)
  const giorno = data ?? giornoAcquisti(dati.sessioni)
  const periodo = (chiave: string) => periodi[chiave] ?? periodoStandard()
  const aperti = casi.filter((c) => !(c.chiave in risposte)).length
  const daSalvare = acquisti.length + uscite.length + prezzi.length + prestiti.length
  const differenze =
    acquisti.length +
    uscite.length +
    prezzi.length +
    daRiportare.length +
    casi.filter((c) => c.tipo === 'prestito' && risposte[c.chiave] !== NO).length +
    altrove.length

  const salva = () =>
    void esegui(async () => {
      await importaRose({
        file: nome,
        impronta,
        data: acquisti.length > 0 ? giorno : null,
        acquisti,
        uscite,
        prezzi,
        prestiti: prestiti.map((x) => ({ ...x, ...periodo(x.chiave) })),
      })
      fatto(
        daSalvare === 0
          ? 'Le rose non cambiano'
          : `Acquisti: ${acquisti.length}, uscite: ${uscite.length}, costi aggiornati: ${prezzi.length}, prestiti: ${prestiti.length}`,
      )
      return {}
    })

  return (
    <>
      <GiaCaricato caricato={dati.giaCaricato} />
      <Errori errori={errori} />
      <dl className="numeri">
        <Numero titolo="Uguali" valore={uguali} />
        <Numero titolo="Differenze" valore={differenze} />
        <Numero titolo="Da verificare" valore={aperti} />
      </dl>

      {casi.length > 0 && (
        <section>
          <h2>Da verificare</h2>
          <TuttiInPrestito
            casi={casi.filter((c) => !(c.chiave in risposte))}
            rispondi={(r) => setRisposte({ ...risposte, ...r })}
          />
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

      {acquisti.length + uscite.length + prezzi.length > 0 && (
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
            <Gruppo titolo="Costi aggiornati da Leghe" quanti={prezzi.length}>
              {prezzi.map((x) => (
                <Giocatore
                  key={x.giocatore}
                  nome={x.nome}
                  nota={`${x.squadra.nome}: da ${x.prima} a ${x.prezzo}`}
                />
              ))}
            </Gruppo>
            <Gruppo titolo="Escono dalle rose" quanti={uscite.length}>
              {uscite.map((u) => (
                <Giocatore
                  key={u.giocatore}
                  nome={u.nome}
                  nota={`Lascia ${u.squadra.nome}${acquisti.some((a) => a.giocatore === u.giocatore) ? '' : ': nel file non c’è più'}`}
                />
              ))}
            </Gruppo>
          </ul>
          {uscite.length > 0 && (
            <p className="nota-pagina">
              Chi esce perde anche contratto e prestito. Se il file è sbagliato si può annullare
              dallo storico.
            </p>
          )}
        </section>
      )}

      {daRiportare.length > 0 && (
        <section>
          <h2>Da scrivere su Leghe</h2>
          <p className="nota-pagina">
            Sotto contratto e U21 hanno preso il FVM di giugno, ma su Leghe c'è ancora il costo
            vecchio. Nell'app il valore resta quello nuovo.
          </p>
          <ul className="righe">
            {daRiportare.map((x) => (
              <Giocatore
                key={x.giocatore}
                nome={x.nome}
                nota={`${x.squadra.nome}: su Leghe è ${x.prezzo}, scrivi ${x.prima}`}
              />
            ))}
          </ul>
        </section>
      )}

      {altrove.length > 0 && (
        <section>
          <h2>Da registrare a parte</h2>
          <p className="nota-pagina">
            Trattative e altri prestiti non si salvano da questo file: le rose dell'app restano come
            sono. Se l'operazione è già registrata, la trovi collegata.
          </p>
          <ul className="righe">
            {altrove.map(({ chiave, ...d }) => (
              <Giocatore key={chiave} {...d} />
            ))}
          </ul>
        </section>
      )}

      {errori.length === 0 && differenze + aperti === 0 && (
        <Avviso tono="ok" titolo="Le rose dell'app coincidono con il file" />
      )}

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
            value={giorno}
            onChange={(e) => setData(e.target.value)}
            required
          />
        )}
        {prestiti.map((x) => (
          <fieldset key={x.chiave} className="scheda">
            <legend>
              Prestito di {x.nome}, da {x.di} a {x.a.nome}
            </legend>
            <DatePrestito
              valore={periodo(x.chiave)}
              cambia={(v) => setPeriodi({ ...periodi, [x.chiave]: v })}
            />
          </fieldset>
        ))}
        <MostraEsito esito={esito} />
        <button className="pulsante largo" disabled={attesa || aperti > 0 || errori.length > 0}>
          {attesa
            ? 'Un momento…'
            : errori.length > 0
              ? 'Conferma: prima risolvi gli errori'
              : aperti > 0
                ? `Conferma: prima risolvi ${aperti === 1 ? '1 caso' : `${aperti} casi`}`
                : daSalvare > 0
                  ? 'Conferma e salva'
                  : 'Conferma il file'}
        </button>
        <small className="nota">
          {daSalvare > 0 || aperti > 0
            ? "Finché non confermi, non cambia nulla. I contratti di chi resta sono quelli dell'app."
            : 'Le rose non cambiano: si aggiorna solo la data che tutti vedono in Rose.'}
        </small>
      </form>
    </>
  )
}

/** Una sola risposta per tutti i prestiti: dopo si può ancora cambiare ognuno. */
function TuttiInPrestito(p: {
  casi: Caso[]
  rispondi: (risposte: Record<string, number>) => void
}) {
  const prestiti = p.casi.filter((c) => c.tipo === 'prestito')
  if (prestiti.length < 2) return null
  return (
    <div className="azioni">
      <button
        className="pulsante secondario"
        onClick={() => p.rispondi(Object.fromEntries(prestiti.map((c) => [c.chiave, SI])))}
      >
        Prestiti: sì a tutti e {prestiti.length}
      </button>
    </div>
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
          nota="Nel file è in più squadre e il costo non basta a capirlo."
          scelte={c.offerte.map((o) => ({
            testo: `${o.squadra.nome}, costo ${o.costo}`,
            valore: o.squadra.id,
          }))}
        />
      )
    case 'prestito':
      return (
        <Domanda
          {...comuni}
          titolo={`${c.nome} è in prestito?`}
          nota={`Nel file è di ${c.di}, che lo ha pagato, e a costo 0 in ${c.a}: dovrebbe giocare lì.`}
          scelte={[
            { testo: `Sì, è in prestito a ${c.a}`, valore: SI },
            { testo: 'No, non registrarlo', valore: NO },
          ]}
        />
      )
    case 'passato':
      return (
        <Domanda
          {...comuni}
          titolo={`Come è passato ${c.nome} a ${c.a}?`}
          nota={`Nell'app è di ${c.da} e nessuna trattativa spiega il cambio.`}
          scelte={[
            { testo: 'Svincolato e ricomprato', valore: SI },
            { testo: 'Con una trattativa o un prestito, da registrare', valore: NO },
          ]}
        />
      )
  }
}
