import { useState } from 'react'
import { useAzione } from '../dati'
import { leggiRiepilogo } from '../riepilogo'
import { Campo } from './Campo'
import { MostraEsito } from './Esito'

/** Un testo da incollare nel gruppo, che prima si può ritoccare. */
export function RiepilogoWhatsApp() {
  const [testo, setTesto] = useState<string>()
  const [copiato, setCopiato] = useState(false)
  const { attesa, esito, esegui } = useAzione(async () => {})
  return (
    <section>
      <h2>Riepilogo per il gruppo</h2>
      {testo === undefined ? (
        <button
          className="pulsante secondario largo"
          disabled={attesa}
          onClick={() =>
            void esegui(async () => {
              setTesto(await leggiRiepilogo())
              return {}
            })
          }
        >
          {attesa ? 'Un momento…' : 'Prepara il testo per WhatsApp'}
        </button>
      ) : (
        <>
          <Campo etichetta="Testo" nota="Contiene solo ciò che nell’app vedono tutti.">
            {(campo) => (
              <textarea
                {...campo}
                rows={12}
                value={testo}
                onChange={(e) => {
                  setTesto(e.target.value)
                  setCopiato(false)
                }}
              />
            )}
          </Campo>
          <div className="azioni">
            <button
              className="pulsante"
              onClick={() =>
                void navigator.clipboard.writeText(testo).then(
                  () => setCopiato(true),
                  () => setCopiato(false),
                )
              }
            >
              {copiato ? 'Copiato' : 'Copia'}
            </button>
            <a
              className="pulsante secondario"
              href={`https://wa.me/?text=${encodeURIComponent(testo)}`}
              target="_blank"
              rel="noreferrer"
            >
              Apri WhatsApp
            </a>
          </div>
        </>
      )}
      <MostraEsito esito={esito} />
    </section>
  )
}
