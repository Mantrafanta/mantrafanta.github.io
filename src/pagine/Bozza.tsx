import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Ruoli } from '../componenti/Giocatore'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { Passi } from '../componenti/Passi'
import { corrisponde } from '../cerca'
import { controllaConti, controllaRiacquisti, type Controllo } from '../controlli'
import { useAzione, useDati } from '../dati'
import { numero } from '../formato'
import { oggi } from '../prestiti'
import type { InRosa, Squadra } from '../rose'
import { situazione } from '../sessioni'
import {
  cedibili,
  effetto,
  effettoProposto,
  eliminaBozza,
  leggiBozza,
  proponi,
  salvaTrattativa,
  type Conti,
  type DatiBozza,
  type Effetto,
  type Scambio,
  type Trattativa,
} from '../trattative'

export function Bozza() {
  const id = Number(useParams().bozza)
  const leggi = useCallback(() => leggiBozza(id), [id])
  const { dati, errore, carica } = useDati(leggi)
  const t = dati?.trattativa
  return (
    <>
      <Link className="indietro" to="/mercato">
        <Icona nome="indietro" lato={18} /> Mercato
      </Link>
      <Pagina titolo="Nuova trattativa">
        {!dati ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : t?.stato === 'bozza' ? (
          <Modulo key={t.id} dati={dati} trattativa={t} />
        ) : (
          <div className="scheda">
            {t ? 'Questa trattativa è già stata proposta.' : 'Questa bozza non esiste più.'}
          </div>
        )}
      </Pagina>
    </>
  )
}

/** Salva poco dopo l'ultima modifica, una richiesta alla volta: l'ultima scritta è quella che resta. */
function useSalvataggio(id: number, s: Scambio) {
  const coda = useRef<Promise<unknown>>(Promise.resolve())
  const salvato = useRef<Scambio>(null)
  const attuale = useRef(s)
  const [errore, setErrore] = useState<string>()

  const salva = useCallback(() => {
    const lavoro = coda.current.then(async () => {
      const daSalvare = attuale.current
      if (daSalvare === salvato.current) return
      await salvaTrattativa(id, daSalvare)
      salvato.current = daSalvare
      setErrore(undefined)
    })
    coda.current = lavoro.catch((e: Error) => setErrore(e.message))
    return lavoro
  }, [id])

  useEffect(() => {
    attuale.current = s
    const timer = setTimeout(() => void salva().catch(() => {}), 600)
    return () => clearTimeout(timer)
  }, [s, salva])
  // Uscendo dalla pagina non si perde l'ultima modifica.
  useEffect(() => () => void salva().catch(() => {}), [salva])
  return { salva, errore }
}

function Modulo({ dati, trattativa: t }: { dati: DatiBozza; trattativa: Trattativa }) {
  const [s, setS] = useState<Scambio>({
    crediti_proponente: t.crediti_proponente,
    crediti_altra: t.crediti_altra,
    effetto_il: t.effetto_il && t.effetto_il >= oggi() ? t.effetto_il : effettoProposto(dati.asta),
    giocatori: t.giocatori,
  })
  const [passo, setPasso] = useState<2 | 3>(2)
  const passaA = (n: 2 | 3) => {
    setPasso(n)
    window.scrollTo(0, 0)
  }
  const [elimina, setElimina] = useState(false)
  const { salva, errore } = useSalvataggio(t.id, s)
  const { attesa, esito, esegui } = useAzione(async () => {})
  const vai = useNavigate()

  const mia = dati.rose.squadre.find((x) => x.id === t.proponente)!
  const altra = dati.rose.squadre.find((x) => x.id === t.altra)!
  const tutti = new Map(dati.rose.squadre.flatMap((x) => cedibili(x)).map((g) => [g.giocatore, g]))
  const scelti = (squadra: number) =>
    s.giocatori
      .filter((g) => g.da === squadra)
      .flatMap((g) => tutti.get(g.giocatore) ?? [])
      .filter((g) => g.proprietaria === squadra)
  const cedo = scelti(mia.id)
  const ricevo = scelti(altra.id)
  const persi = s.giocatori.filter(
    (g) => ![...cedo, ...ricevo].some((x) => x.giocatore === g.giocatore),
  )
  const cambia = (parte: Partial<Scambio>) => setS({ ...s, ...parte })
  const togli = (id: number) => cambia({ giocatori: s.giocatori.filter((g) => g.giocatore !== id) })
  const aggiungi = (g: InRosa) =>
    cambia({
      giocatori: [...s.giocatori, { giocatore: g.giocatore, da: g.proprietaria, nome: g.nome }],
    })
  const { aperta } = situazione(dati.sessioni)
  const riacquisti = [
    ...controllaRiacquisti(mia, ricevo, dati.concluse, aperta),
    ...controllaRiacquisti(altra, cedo, dati.concluse, aperta),
  ]
  const riepilogo = (
    squadra: Squadra,
    cede: InRosa[],
    riceve: InRosa[],
    paga: number,
    incassa: number,
  ) => {
    const e = effetto(squadra, cede, riceve, paga, incassa)
    return (
      <Riepilogo
        nome={squadra.nome}
        effetto={e}
        avvisi={controllaConti(e.dopo, dati.rose.limiti, !!aperta)}
      />
    )
  }
  const manca =
    persi.length > 0
      ? 'Togli prima i giocatori che non si possono più scambiare.'
      : cedo.length + ricevo.length === 0
        ? 'Scegli almeno un giocatore.'
        : null

  const lato = (
    squadra: Squadra,
    giocatori: InRosa[],
    campo: 'crediti_proponente' | 'crediti_altra',
  ) => (
    <Lato
      squadra={squadra}
      scelti={giocatori}
      crediti={s[campo]}
      cambiaCrediti={(n) => cambia({ [campo]: n })}
      aggiungi={aggiungi}
      togli={togli}
    />
  )

  return (
    <>
      <Passi passo={passo} nome={passo === 2 ? 'che cosa si scambia' : 'riepilogo'} />
      {errore && (
        <Avviso tono="errore" titolo="Bozza non salvata">
          {errore}{' '}
          <button className="collegamento" onClick={() => void salva().catch(() => {})}>
            Riprova
          </button>
        </Avviso>
      )}
      {passo === 2 ? (
        <>
          {persi.map((g) => (
            <Avviso key={g.giocatore} titolo={`${g.nome} non si può più scambiare`}>
              Ha cambiato squadra o è in prestito.{' '}
              <button className="collegamento" onClick={() => togli(g.giocatore)}>
                Togli
              </button>
            </Avviso>
          ))}
          <div className="colonne">
            {lato(mia, cedo, 'crediti_proponente')}
            {lato(altra, ricevo, 'crediti_altra')}
          </div>
          <Controlli avvisi={riacquisti} />
          <div className="azioni conferma">
            <button className="pulsante" disabled={manca !== null} onClick={() => passaA(3)}>
              Avanti
            </button>
            {elimina ? (
              <>
                <button
                  className="pulsante secondario"
                  disabled={attesa}
                  onClick={() =>
                    void esegui(async () => {
                      await salva()
                      await eliminaBozza(t.id)
                      await vai('/mercato', { replace: true })
                      return {}
                    })
                  }
                >
                  Sì, elimina la bozza
                </button>
                <button className="pulsante secondario" onClick={() => setElimina(false)}>
                  No, tienila
                </button>
              </>
            ) : (
              <button className="pulsante secondario" onClick={() => setElimina(true)}>
                Elimina bozza
              </button>
            )}
          </div>
          <MostraEsito esito={esito} />
          <small className="nota">{manca ?? 'La bozza si salva da sola e la vedi solo tu.'}</small>
        </>
      ) : (
        <>
          <div className="colonne">
            {riepilogo(mia, cedo, ricevo, s.crediti_proponente, s.crediti_altra)}
            {riepilogo(altra, ricevo, cedo, s.crediti_altra, s.crediti_proponente)}
          </div>
          <Controlli avvisi={riacquisti} />
          <div className="conferma">
            {[...cedo, ...ricevo]
              .filter((g) => g.contratto_al)
              .map((g) => (
                <Avviso key={g.giocatore} titolo={`Il contratto di ${g.nome} decade`} regola="13.1">
                  Succede a ogni trasferimento.
                </Avviso>
              ))}
            <Campo
              etichetta="Data di effetto"
              nota="Il giorno in cui giocatori e crediti passano di squadra."
              type="date"
              required
              min={oggi()}
              value={s.effetto_il ?? ''}
              onChange={(e) => cambia({ effetto_il: e.target.value || null })}
            />
            {!aperta && (
              <Avviso titolo="Mercato chiuso" regola="8">
                La bozza resta salvata: la proponi quando il mercato riapre.
              </Avviso>
            )}
            <MostraEsito esito={esito} />
            <div className="azioni">
              <button
                className="pulsante"
                disabled={attesa || !aperta || !s.effetto_il}
                onClick={() =>
                  void esegui(async () => {
                    await salva()
                    await proponi(t.id)
                    await vai('/mercato', { replace: true })
                    return {}
                  })
                }
              >
                Proponi
              </button>
              <button className="pulsante secondario" onClick={() => passaA(2)}>
                Indietro
              </button>
            </div>
            <small className="nota">
              Dopo la proposta la vedono tutti. L’accordo resta ufficiale su WhatsApp.
            </small>
          </div>
        </>
      )}
    </>
  )
}

function Lato(p: {
  squadra: Squadra
  scelti: InRosa[]
  crediti: number
  cambiaCrediti: (n: number) => void
  aggiungi: (g: InRosa) => void
  togli: (id: number) => void
}) {
  const [aperto, setAperto] = useState(false)
  const [cercato, setCercato] = useState('')
  const nome = p.squadra.nome
  const altri = cedibili(p.squadra).filter(
    (g) => !p.scelti.includes(g) && corrisponde(g.nome, cercato),
  )
  return (
    <section>
      <h2>{nome} cede</h2>
      <ul className="righe">
        {p.scelti.map((g) => (
          <li key={g.giocatore} className="riga">
            <DatiGiocatore g={g} />
            <button
              className="collegamento"
              aria-label={`Togli ${g.nome}`}
              onClick={() => p.togli(g.giocatore)}
            >
              Togli
            </button>
          </li>
        ))}
        <li>
          <button
            className="riga riga-pulsante"
            aria-expanded={aperto}
            aria-label={`Aggiungi un giocatore di ${nome}`}
            onClick={() => setAperto(!aperto)}
          >
            <Icona nome="piu" lato={22} />
            <span className="riga-testo">Aggiungi un giocatore</span>
          </button>
          {aperto && (
            <div className="scelta-giocatore">
              <input
                className="cerca"
                type="search"
                aria-label={`Cerca un giocatore di ${nome}`}
                placeholder="Cerca per nome"
                autoComplete="off"
                value={cercato}
                onChange={(e) => setCercato(e.target.value)}
              />
              <ul className="movimenti">
                {altri.map((g) => (
                  <li key={g.giocatore}>
                    <button
                      className="riga riga-pulsante"
                      onClick={() => {
                        p.aggiungi(g)
                        setAperto(false)
                        setCercato('')
                      }}
                    >
                      <DatiGiocatore g={g} />
                    </button>
                  </li>
                ))}
                {altri.length === 0 && <li className="riga">Nessun giocatore.</li>}
              </ul>
            </div>
          )}
        </li>
        <li className="riga valore-riga">
          <label className="riga-testo">
            Crediti
            <span className="valore">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                aria-label={`Crediti pagati da ${nome}`}
                value={p.crediti === 0 ? '' : p.crediti}
                placeholder="0"
                onChange={(e) =>
                  p.cambiaCrediti(Math.max(0, Math.trunc(Number(e.target.value) || 0)))
                }
              />
            </span>
          </label>
        </li>
      </ul>
    </section>
  )
}

function DatiGiocatore({ g }: { g: InRosa }) {
  return (
    <>
      <Ruoli ruoli={g.ruoli} />
      <span className="riga-testo">
        <strong>{g.nome}</strong>
        <small>
          prezzo {g.prezzo}, FVM {g.fvm ?? 'non disponibile'}
          {g.contratto_al && ', sotto contratto'}
        </small>
      </span>
    </>
  )
}

const VOCI: [keyof Conti, string][] = [
  ['giocatori', 'Giocatori'],
  ['portieri', 'Portieri'],
  ['valore', 'Valore rosa'],
  ['crediti', 'Crediti da spendere'],
  ['budget', 'Budget'],
]
const cifra = (n: number) => numero(n).replace('-', '−')

function Controlli({ avvisi }: { avvisi: Controllo[] }) {
  if (avvisi.length === 0) return null
  return (
    <div className="conferma">
      {avvisi.map((a) => (
        <Avviso
          key={a.titolo}
          tono={a.grave ? 'errore' : 'avviso'}
          titolo={a.titolo}
          regola={a.regola}
        >
          {a.testo}
        </Avviso>
      ))}
    </div>
  )
}

function Riepilogo({
  nome,
  effetto: e,
  avvisi,
}: {
  nome: string
  effetto: Effetto
  avvisi: Controllo[]
}) {
  return (
    <section>
      <h2>{nome}</h2>
      <ul className="righe">
        <li className="riga">
          <span className="riga-testo">
            <strong>Riceve {e.riceve}</strong>
          </span>
        </li>
        {VOCI.map(([chiave, voce]) => (
          <li key={chiave} className="riga">
            <span className="riga-testo">{voce}</span>
            <strong>
              {cifra(e.prima[chiave])} → {cifra(e.dopo[chiave])}
            </strong>
          </li>
        ))}
      </ul>
      <Controlli avvisi={avvisi} />
    </section>
  )
}
