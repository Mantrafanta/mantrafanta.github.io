import { useState, type FormEvent } from 'react'
import { Campo } from '../componenti/Campo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { StatoMercato } from '../componenti/StatoMercato'
import { useAzione, useDati } from '../dati'
import { oggi } from '../prestiti'
import {
  eliminaSessione,
  leggiSessioni,
  periodo,
  salvaSessione,
  stato,
  type SessioneMercato,
} from '../sessioni'
import { SoloTriumvirato } from './SoloAdmin'

export function Sessioni() {
  return (
    <SoloTriumvirato titolo="Sessioni di mercato">
      <Elenco />
    </SoloTriumvirato>
  )
}

type Modulo = { id: number | null; nome: string; dal: string; al: string }
const TONI = { aperta: 'tono-ok', 'in programma': 'tono-info', chiusa: '' }

function Elenco() {
  const { dati, errore, carica } = useDati(leggiSessioni)
  const { attesa, esito, esegui } = useAzione(carica)
  const [modulo, setModulo] = useState<Modulo>()
  if (!dati) return <StatoLettura errore={errore} carica={carica} />

  const chiudiSeFatto = (fatto: boolean) => {
    if (fatto) setModulo(undefined)
  }
  return (
    <>
      <StatoMercato sessioni={dati} />
      <MostraEsito esito={esito} />
      {modulo ? (
        <ModuloSessione
          key={modulo.id}
          iniziale={modulo}
          iniziata={modulo.id !== null && modulo.dal <= oggi()}
          attesa={attesa}
          annulla={() => setModulo(undefined)}
          salva={(m) =>
            void esegui(async () => {
              await salvaSessione({ ...m, al: m.al || null })
              return { fatto: 'Sessione salvata' }
            }).then(chiudiSeFatto)
          }
          elimina={(id) =>
            void esegui(async () => {
              await eliminaSessione(id)
              return { fatto: 'Sessione eliminata' }
            }).then(chiudiSeFatto)
          }
        />
      ) : (
        <button
          className="pulsante largo"
          onClick={() => setModulo({ id: null, nome: '', dal: oggi(), al: '' })}
        >
          Nuova sessione
        </button>
      )}
      {dati.length > 0 && (
        <section>
          <h2>Sessioni</h2>
          <ul className="righe">
            {dati.map((s) => (
              <li key={s.id} className="riga">
                <Riga sessione={s} modifica={() => setModulo({ ...s, al: s.al ?? '' })} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function Riga({ sessione: s, modifica }: { sessione: SessioneMercato; modifica: () => void }) {
  const adesso = stato(s)
  return (
    <>
      <span className="riga-testo">
        <strong>{s.nome}</strong>
        <small>{periodo(s)}</small>
        <span className={`etichetta ${TONI[adesso]}`}>{adesso}</span>
      </span>
      {adesso !== 'chiusa' && (
        <button
          className="pulsante secondario"
          aria-label={`Modifica ${s.nome}`}
          onClick={modifica}
        >
          Modifica
        </button>
      )}
    </>
  )
}

/** Ha effetto su tutte le squadre: prima di salvare o eliminare si rilegge e si conferma. */
function ModuloSessione(p: {
  iniziale: Modulo
  iniziata: boolean
  attesa: boolean
  salva: (m: Modulo) => void
  elimina: (id: number) => void
  annulla: () => void
}) {
  const [m, setM] = useState(p.iniziale)
  const [passo, setPasso] = useState<'scrivi' | 'salva' | 'elimina'>('scrivi')
  const cambia = (campo: Partial<Modulo>) => setM({ ...m, ...campo })

  if (passo !== 'scrivi') {
    const elimina = passo === 'elimina'
    return (
      <div className="scheda">
        <strong>
          {elimina ? `Eliminare ${p.iniziale.nome}?` : `Mercato aperto ${periodo(m)}?`}
        </strong>
        <p>
          {elimina
            ? 'In quei giorni il mercato resterà chiuso.'
            : `${m.nome}: vale per tutte le squadre, e l’ultimo giorno il mercato è aperto fino a mezzanotte.`}
        </p>
        <div className="azioni">
          <button
            className="pulsante"
            disabled={p.attesa}
            onClick={() => (elimina ? p.elimina(m.id!) : p.salva(m))}
          >
            {elimina ? 'Sì, elimina' : 'Sì, conferma'}
          </button>
          <button
            className="pulsante secondario"
            disabled={p.attesa}
            onClick={() => setPasso('scrivi')}
          >
            No, torna indietro
          </button>
        </div>
      </div>
    )
  }
  return (
    <form
      className="scheda"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        setPasso('salva')
      }}
    >
      <Campo
        etichetta="Nome"
        placeholder="Mercato invernale"
        required
        value={m.nome}
        onChange={(e) => cambia({ nome: e.target.value })}
      />
      <div className="affiancati">
        <Campo
          etichetta="Primo giorno"
          type="date"
          required
          disabled={p.iniziata}
          value={m.dal}
          onChange={(e) => cambia({ dal: e.target.value })}
        />
        <Campo
          etichetta="Ultimo giorno"
          type="date"
          min={m.dal > oggi() ? m.dal : oggi()}
          value={m.al}
          onChange={(e) => cambia({ al: e.target.value })}
        />
      </div>
      <p className="nota-pagina">
        {p.iniziata
          ? 'Per chiudere il mercato oggi, scegli oggi come ultimo giorno.'
          : 'Se non sai ancora quando finisce, lascia vuoto l’ultimo giorno.'}
      </p>
      <div className="azioni">
        <button className="pulsante">Continua</button>
        <button type="button" className="pulsante secondario" onClick={p.annulla}>
          Annulla
        </button>
        {m.id !== null && !p.iniziata && (
          <button type="button" className="pulsante secondario" onClick={() => setPasso('elimina')}>
            Elimina
          </button>
        )}
      </div>
    </form>
  )
}
