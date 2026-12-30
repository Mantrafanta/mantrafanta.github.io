import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { MostraEsito } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { Maglia, Stemma } from '../componenti/Stemma'
import { useAzione } from '../dati'
import { salvaStemma, togliStemma, useStemmi } from '../stemmi'

/** Ogni presidente cambia solo lo stemma della sua squadra. */
export function StemmaSquadra() {
  const { squadra } = useUtente()
  const dallaRosa = (useLocation().state as { rosa?: boolean } | null)?.rosa
  return (
    <>
      <Link className="indietro" to={squadra && dallaRosa ? `/rose/${squadra.id}` : '/altro'}>
        <Icona nome="indietro" lato={18} /> {squadra && dallaRosa ? squadra.nome : 'Altro'}
      </Link>
      <Pagina
        titolo="Stemma"
        figura={squadra && <Stemma id={squadra.id} nome={squadra.nome} lato={96} />}
        sotto={squadra?.nome}
        evidenza={
          squadra && (
            <div className="prova-maglia">
              <Maglia squadra={squadra.id} testo="Pc" />
              <span>La maglia prende i colori dello stemma.</span>
            </div>
          )
        }
      >
        {squadra ? (
          <Cambia squadra={squadra.id} />
        ) : (
          <div className="scheda">Non sei presidente di nessuna squadra.</div>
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
