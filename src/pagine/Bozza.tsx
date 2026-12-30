import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { ElencoCondizioni, ScriviCondizioni } from '../componenti/Condizioni'
import { Controlli, EffettoTrattativa } from '../componenti/EffettoTrattativa'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Ruoli } from '../componenti/Giocatore'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { Passi } from '../componenti/Passi'
import { corrisponde } from '../cerca'
import { compatibile, eDiritto } from '../condizioni'
import { useAzione, useDati } from '../dati'
import { oggi, periodoStandard } from '../prestiti'
import type { InRosa, Squadra } from '../rose'
import { situazione } from '../sessioni'
import {
  cedibili,
  controlla,
  effettoProposto,
  eliminaBozza,
  leggiBozza,
  proponi,
  salvaTrattativa,
  type DatiBozza,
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

const NOMI = { 2: 'che cosa si scambia', 3: 'condizioni', 4: 'riepilogo' }

function Modulo({ dati, trattativa: t }: { dati: DatiBozza; trattativa: Trattativa }) {
  const [s, setS] = useState<Scambio>({
    crediti_proponente: t.crediti_proponente,
    crediti_altra: t.crediti_altra,
    effetto_il: t.effetto_il && t.effetto_il >= oggi() ? t.effetto_il : effettoProposto(dati.asta),
    giocatori: t.giocatori,
    condizioni: t.condizioni,
  })
  const [passo, setPasso] = useState<2 | 3 | 4>(2)
  const passaA = (n: 2 | 3 | 4) => {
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
  // Un pagamento resta anche se il suo giocatore esce dallo scambio: decide chi scrive se toglierlo.
  // Un riscatto o una recompra senza giocatore non ha senso.
  const togli = (id: number) =>
    cambia({
      giocatori: s.giocatori.filter((g) => g.giocatore !== id),
      condizioni: s.condizioni
        .filter((c) => c.giocatore !== id || !eDiritto(c.tipo))
        .map((c) => (c.giocatore === id ? { ...c, giocatore: null } : c)),
    })
  const presta = (id: number, prestito_al: string | null) =>
    cambia({
      giocatori: s.giocatori.map((g) => (g.giocatore === id ? { ...g, prestito_al } : g)),
      condizioni: s.condizioni.filter(
        (c) => c.giocatore !== id || compatibile(c.tipo, prestito_al !== null),
      ),
    })
  const aggiungi = (g: InRosa) =>
    cambia({
      giocatori: [
        ...s.giocatori,
        { giocatore: g.giocatore, da: g.proprietaria, nome: g.nome, prestito_al: null },
      ],
    })
  const { aperta } = situazione(dati.sessioni)
  const { lati, riacquisti, accordi } = controlla(dati, t, cedo, ricevo, s)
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
      prestitoAl={(id) => s.giocatori.find((g) => g.giocatore === id)!.prestito_al}
      presta={presta}
      dal={s.effetto_il ?? oggi()}
    />
  )

  return (
    <>
      <Passi passo={passo} nome={NOMI[passo]} />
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
      ) : passo === 3 ? (
        <ScriviCondizioni
          condizioni={s.condizioni}
          giocatori={s.giocatori}
          squadre={[mia, altra]}
          dal={s.effetto_il ?? oggi()}
          cambia={(condizioni) => cambia({ condizioni })}
        >
          <div className="azioni conferma">
            <button className="pulsante" onClick={() => passaA(4)}>
              Avanti
            </button>
            <button className="pulsante secondario" onClick={() => passaA(2)}>
              Indietro
            </button>
          </div>
        </ScriviCondizioni>
      ) : (
        <>
          <EffettoTrattativa lati={lati} comuni={[...riacquisti, ...accordi]} />
          {s.condizioni.length > 0 && (
            <section>
              <h2>Condizioni e pagamenti futuri</h2>
              <ElencoCondizioni
                condizioni={s.condizioni}
                giocatori={s.giocatori}
                squadre={[mia, altra]}
              />
            </section>
          )}
          <div className="conferma">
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
              <button className="pulsante secondario" onClick={() => passaA(3)}>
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
  prestitoAl: (id: number) => string | null
  /** Con una data va in prestito fino a quel giorno, senza passa a titolo definitivo. */
  presta: (id: number, al: string | null) => void
  dal: string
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
          <li key={g.giocatore}>
            <div className="riga">
              <DatiGiocatore g={g} />
              <button
                className="collegamento"
                aria-label={`Togli ${g.nome}`}
                onClick={() => p.togli(g.giocatore)}
              >
                Togli
              </button>
            </div>
            <Passaggio
              nome={g.nome}
              al={p.prestitoAl(g.giocatore)}
              dal={p.dal}
              cambia={(al) => p.presta(g.giocatore, al)}
            />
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

/** A titolo definitivo o in prestito, e fino a quando. */
function Passaggio(p: {
  nome: string
  al: string | null
  dal: string
  cambia: (al: string | null) => void
}) {
  return (
    <div className="passaggio">
      <select
        aria-label={`Come passa ${p.nome}`}
        value={p.al ? 'prestito' : 'definitivo'}
        onChange={(e) => p.cambia(e.target.value === 'prestito' ? periodoStandard(p.dal).al : null)}
      >
        <option value="definitivo">A titolo definitivo</option>
        <option value="prestito">In prestito</option>
      </select>
      {p.al && (
        <input
          type="date"
          aria-label={`Fine del prestito di ${p.nome}`}
          required
          min={p.dal}
          value={p.al}
          // Una data cancellata non diventa una cessione: resta quella di prima.
          onChange={(e) => e.target.value && p.cambia(e.target.value)}
        />
      )}
    </div>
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
