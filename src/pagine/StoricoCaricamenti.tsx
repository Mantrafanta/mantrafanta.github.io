import { useState } from 'react'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { useAzione, useDati } from '../dati'
import { dataEstesa } from '../formato'
import { TIPI, type Letto } from '../importazione/riconosci'
import { annulla, annullabili, leggiStorico, type Caricamento } from '../importazione/storico'

const VISIBILI = 10

export function StoricoCaricamenti() {
  const { dati, errore, carica } = useDati(leggiStorico)
  const { attesa, esito, esegui } = useAzione(carica)
  const [scelto, setScelto] = useState<number>()
  const [tutti, setTutti] = useState(false)
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  if (dati.length === 0) return null

  const possibili = annullabili(dati)
  const conferma = (c: Caricamento) =>
    void esegui(async () => {
      await annulla(c.id)
      return { fatto: 'Caricamento annullato: i dati sono tornati come prima' }
    }).then(() => setScelto(undefined))

  return (
    <section>
      <h2>Caricamenti</h2>
      <MostraEsito esito={esito} />
      <ul className="righe">
        {dati.slice(0, tutti ? undefined : VISIBILI).map((c) => (
          <li key={c.id}>
            <div className="riga">
              <span className="riga-testo">
                <strong>{TIPI[c.tipo as Letto['tipo']]}</strong>
                <small>
                  {dataEstesa(c.creato_il)}, {c.file}
                </small>
              </span>
              {c.annullato_il ? (
                <span className="etichetta">Annullato</span>
              ) : (
                possibili.has(c.id) &&
                scelto !== c.id && (
                  <button
                    className="pulsante secondario"
                    aria-label={`Annulla ${c.file}`}
                    disabled={attesa}
                    onClick={() => setScelto(c.id)}
                  >
                    Annulla
                  </button>
                )
              )}
            </div>
            {scelto === c.id && (
              <div className="dubbio">
                <strong>Annullare questo caricamento?</strong>
                <small>
                  I dati tornano com'erano prima del file. Se qualcosa registrato dopo dipende da
                  questi dati, non cambia niente e l'app te lo dice.
                </small>
                <div className="azioni">
                  <button className="pulsante" disabled={attesa} onClick={() => conferma(c)}>
                    {attesa ? 'Un momento…' : 'Sì, annulla'}
                  </button>
                  <button
                    className="pulsante secondario"
                    disabled={attesa}
                    onClick={() => setScelto(undefined)}
                  >
                    No, lascia tutto
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!tutti && dati.length > VISIBILI && (
        <button className="pulsante secondario largo" onClick={() => setTutti(true)}>
          Mostra tutti ({dati.length})
        </button>
      )}
    </section>
  )
}
