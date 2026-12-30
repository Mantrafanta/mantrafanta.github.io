import { useCallback, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { EtichettaDichiarazione } from '../componenti/EtichettaStato'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { nomeRuolo } from '../componenti/Giocatore'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { useAzione, useDati } from '../dati'
import { conSegno, numero } from '../formato'
import { fuoriLimite, type InRosa } from '../rose'
import {
  CASI,
  chiediSvincolo,
  leggiCasi,
  leggiLiberi,
  leggiSvincoli,
  type CasoSvincolo,
  type DatiSvincoli,
  type Libero,
  type Recupero,
} from '../svincoli'

export function Svincoli() {
  const { dati, errore, carica } = useDati(leggiSvincoli)
  return (
    <>
      <Link className="indietro" to="/altro">
        <Icona nome="indietro" lato={18} /> Altro
      </Link>
      <Pagina titolo="Svincoli">
        {dati ? (
          <Contenuto dati={dati} carica={carica} />
        ) : (
          <StatoLettura errore={errore} carica={carica} />
        )}
      </Pagina>
    </>
  )
}

function Contenuto({ dati, carica }: { dati: DatiSvincoli; carica: () => Promise<unknown> }) {
  const { squadra, triumvirato } = useUtente()
  const [parametri, setParametri] = useSearchParams()
  const { squadre } = dati.rose
  const tutti = squadre.flatMap((s) => [...s.rosa, ...s.ceduti])
  const giocatore = tutti.find((g) => g.giocatore === Number(parametri.get('giocatore')))
  const [scelta, setScelta] = useState(
    (triumvirato && giocatore?.proprietaria) || squadra?.id || squadre[0]?.id,
  )
  if (!squadra && !triumvirato)
    return <div className="scheda">Non sei presidente di nessuna squadra.</div>

  const sua = squadre.find((s) => s.id === scelta)!
  const g = giocatore?.proprietaria === scelta ? giocatore : undefined
  const scegli = (id: string) => setParametri(id ? { giocatore: id } : {}, { replace: true })
  const suoi = [...sua.rosa, ...sua.ceduti]
    .filter((x) => x.proprietaria === scelta)
    .toSorted((a, b) => a.nome.localeCompare(b.nome, 'it'))
  const richieste = dati.richieste.filter((r) => r.squadra === scelta)
  return (
    <div className="colonne">
      <div>
        <section>
          <h2>Nuovo svincolo</h2>
          {triumvirato && (
            <Campo
              etichetta="Squadra"
              nota={
                scelta === squadra?.id
                  ? undefined
                  : 'Lo registri come Triumvirato, per conto della squadra.'
              }
            >
              {(comuni) => (
                <select
                  {...comuni}
                  value={scelta}
                  onChange={(e) => {
                    setScelta(Number(e.target.value))
                    scegli('')
                  }}
                >
                  {squadre.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              )}
            </Campo>
          )}
          <Campo etichetta="Giocatore">
            {(comuni) => (
              <select
                {...comuni}
                value={g?.giocatore ?? ''}
                onChange={(e) => scegli(e.target.value)}
              >
                <option value="">Scegli il giocatore</option>
                {suoi.map((x) => (
                  <option key={x.giocatore} value={x.giocatore}>
                    {x.nome}, {x.ruoli.map(nomeRuolo).join('/')}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          {g && <Calcolo key={g.giocatore} g={g} dati={dati} carica={carica} />}
        </section>
      </div>
      <section>
        <h2>Richieste</h2>
        <ul className="righe">
          {richieste.map((r) => (
            <li key={r.id}>
              <Link className="riga" to={`/altro/richieste/${r.id}`}>
                <span className="riga-testo">
                  <strong>{r.giocatori.find((x) => x.come === 'svincolo')?.nome}</strong>
                  <small>{CASI[r.caso!]}</small>
                </span>
                <EtichettaDichiarazione stato={r.stato} />
              </Link>
            </li>
          ))}
          {richieste.length === 0 && <li className="riga">Nessuno svincolo.</li>}
        </ul>
      </section>
    </div>
  )
}

type PropsCalcolo = { g: InRosa; dati: DatiSvincoli; carica: () => Promise<unknown> }

function Calcolo(p: PropsCalcolo) {
  const { g, dati } = p
  const leggi = useCallback(async () => {
    const [casi, liberi] = await Promise.all([
      leggiCasi(g.giocatore),
      dati.aperto ? [] : leggiLiberi(g.ruoli, dati.rose),
    ])
    return { casi, liberi }
  }, [g, dati])
  const { dati: letti, errore, carica } = useDati(leggi)
  if (!letti) return <StatoLettura errore={errore} carica={carica} />
  return <Modulo {...p} {...letti} />
}

function Modulo(p: PropsCalcolo & { casi: Recupero[]; liberi: Libero[] }) {
  const { g, dati, casi, liberi } = p
  const [caso, setCaso] = useState<CasoSvincolo | undefined>(casi.find((c) => !c.vietato)?.caso)
  const [sostituto, setSostituto] = useState('')
  const [prezzo, setPrezzo] = useState('')
  const { attesa, esito, esegui } = useAzione(p.carica)
  const scelto = casi.find((c) => c.caso === caso)
  if (esito.fatto) return <MostraEsito esito={esito} />
  if (casi.every((c) => c.vietato) && new Set(casi.map((c) => c.vietato)).size === 1)
    return (
      <Avviso tono="errore" titolo="Non si può svincolare">
        {casi[0]?.vietato ?? 'Oggi non è in nessuna rosa'}.
      </Avviso>
    )

  const conSostituto = !dati.aperto && (caso === 'estero' || caso === 'lascia')
  const entra = conSostituto && sostituto !== ''
  const squadra = dati.rose.squadre.find((s) => s.id === g.proprietaria)!
  const limiti = fuoriLimite(
    squadra.rosa.length - (entra ? 0 : 1),
    squadra.portieri -
      (g.reparto === 'P' ? 1 : 0) +
      (entra && liberi.find((l) => l.id === Number(sostituto))?.ruoli.includes('POR') ? 1 : 0),
    dati.rose.limiti,
  )
  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void esegui(async () => {
          await chiediSvincolo(
            g.giocatore,
            caso!,
            entra ? { giocatore: Number(sostituto), prezzo: Number(prezzo) } : undefined,
          )
          return { fatto: `Richiesta inviata: ${g.nome} resta in rosa finché non è approvata` }
        })
      }}
    >
      <ul className="righe" role="radiogroup" aria-label="Perché lo svincoli">
        {casi.map((c) => (
          <li key={c.caso}>
            <label className="spunta">
              <input
                type="radio"
                name="caso"
                checked={c.caso === caso}
                disabled={!!c.vietato}
                onChange={() => setCaso(c.caso)}
              />
              <span className="riga-testo">
                <strong>{CASI[c.caso]}</strong>
                <small>
                  {c.vietato ??
                    `Il ${c.percento}% ${c.base === 'fvm' ? 'dell’ultimo FVM' : 'del prezzo'} di ${numero(c.valore!)}`}
                </small>
              </span>
              {!c.vietato && <strong>{conSegno(c.recupero!)} cr</strong>}
            </label>
          </li>
        ))}
      </ul>
      {conSostituto && (
        <div className="conferma">
          <Campo
            etichetta="Sostituto"
            nota="Facoltativo. Un giocatore libero con almeno un ruolo in comune, preso su Leghe."
          >
            {(comuni) => (
              <select {...comuni} value={sostituto} onChange={(e) => setSostituto(e.target.value)}>
                <option value="">Nessuno</option>
                {liberi.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}, {l.ruoli.map(nomeRuolo).join('/')}, {l.serie_a}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          {entra && (
            <Campo
              etichetta="Quanto è costato"
              nota="Controlla su Leghe di avere i crediti, compresi quelli recuperati."
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              required
              value={prezzo}
              onChange={(e) => setPrezzo(e.target.value)}
            />
          )}
        </div>
      )}
      {limiti.length > 0 && (
        <Avviso titolo="La rosa sarà fuori limite" regola="7">
          {limiti.join('. ')}.
        </Avviso>
      )}
      {g.contratto_al && scelto && (
        <p className="nota">Il contratto da {g.contratto_anni} ANNI decade.</p>
      )}
      <MostraEsito esito={esito} />
      <button className="pulsante largo conferma" disabled={attesa || !scelto}>
        Chiedi lo svincolo
      </button>
      <p className="nota">
        Lo decide il Triumvirato. Chi è svincolato non si può riprendere nella stessa sessione di
        mercato.
      </p>
    </form>
  )
}
