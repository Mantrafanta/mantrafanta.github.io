import { useCallback, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { Maglia, Stemma } from '../componenti/Stemma'
import { useAzione, useDati } from '../dati'
import { leggiNomi } from '../registro'
import { salvaStemma, togliStemma, useStemmi } from '../stemmi'

/** Il presidente cambia lo stemma della sua squadra, l'admin quello di tutte. */
export function StemmaSquadra() {
  const { squadra: mia, admin } = useUtente()
  const parametro = Number(useParams().squadra) || undefined
  const [scelta, setScelta] = useState(admin ? (parametro ?? mia?.id) : mia?.id)
  const leggi = useCallback(async () => (await leggiNomi()).squadre, [])
  const { dati: squadre, errore, carica } = useDati(leggi)
  const id = scelta ?? (admin && squadre ? Number([...squadre.keys()][0]) : undefined)
  const nome = squadre?.get(String(id))
  return (
    <>
      <Link className="indietro" to={parametro ? `/rose/${parametro}` : '/altro'}>
        <Icona nome="indietro" lato={18} /> {parametro ? 'Rosa' : 'Altro'}
      </Link>
      <Pagina
        titolo="Stemma"
        figura={id && nome && <Stemma id={id} nome={nome} lato={96} />}
        sotto={nome}
        evidenza={
          id &&
          nome && (
            <div className="prova-maglia">
              <Maglia squadra={id} testo="Pc" />
              <span>La maglia prende i colori dello stemma.</span>
            </div>
          )
        }
      >
        {!squadre ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : !id ? (
          <div className="scheda">Non sei presidente di nessuna squadra.</div>
        ) : (
          <>
            {admin && (
              <Campo etichetta="Squadra">
                {(comuni) => (
                  <select
                    {...comuni}
                    value={id}
                    onChange={(e) => setScelta(Number(e.target.value))}
                  >
                    {[...squadre].map(([s, n]) => (
                      <option key={s} value={s}>
                        {n}
                      </option>
                    ))}
                  </select>
                )}
              </Campo>
            )}
            <Cambia key={id} squadra={id} />
          </>
        )}
      </Pagina>
    </>
  )
}

function Cambia({ squadra }: { squadra: number }) {
  const { stemmi, ricarica } = useStemmi()
  const campo = useRef<HTMLInputElement>(null)
  const [sicuro, setSicuro] = useState(false)
  const { attesa, esito, esegui } = useAzione(ricarica)
  const caricato = stemmi.has(squadra)
  return (
    <>
      <p className="nota-pagina">
        Va bene qualunque immagine, meglio se quadrata. Lo sfondo bianco e i margini si tolgono da
        soli. Lo stemma lo vede tutta la Lega.
      </p>
      <MostraEsito esito={esito} />
      {sicuro && <Avviso titolo="Togliere lo stemma?">Torna quello disegnato dall’app.</Avviso>}
      <input
        ref={campo}
        type="file"
        accept="image/*"
        aria-label="Immagine dello stemma"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file)
            void esegui(async () => {
              await salvaStemma(squadra, file)
              return { fatto: 'Stemma cambiato' }
            })
        }}
      />
      <div className="azioni">
        {sicuro ? (
          <>
            <button
              className="pulsante"
              disabled={attesa}
              onClick={() => {
                setSicuro(false)
                void esegui(async () => {
                  await togliStemma(squadra)
                  return { fatto: 'Stemma tolto' }
                })
              }}
            >
              Sì, togli
            </button>
            <button className="pulsante secondario" onClick={() => setSicuro(false)}>
              No, lascialo
            </button>
          </>
        ) : (
          <>
            <button className="pulsante" disabled={attesa} onClick={() => campo.current?.click()}>
              {attesa ? 'Un momento…' : caricato ? 'Cambia immagine' : 'Scegli un’immagine'}
            </button>
            {caricato && (
              <button
                className="pulsante secondario"
                disabled={attesa}
                onClick={() => setSicuro(true)}
              >
                Togli
              </button>
            )}
          </>
        )}
      </div>
    </>
  )
}
