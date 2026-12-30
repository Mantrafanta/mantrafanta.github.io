import { useState, type FormEvent } from 'react'
import { leggiCalendario, perCampo, salvaCalendario, type Calendario } from '../calendario'
import { spiega, useAzione, useDati } from '../dati'
import { dataEstesa } from '../formato'
import { oggi } from '../prestiti'
import { supabase } from '../supabase'
import { Campo } from './Campo'
import { MostraEsito, StatoLettura } from './Esito'

async function leggi() {
  const [stagioni, squadre] = await Promise.all([
    leggiCalendario(),
    supabase.from('squadre').select('id, nome').order('nome'),
  ])
  if (squadre.error) throw new Error(spiega(squadre.error))
  return { stagioni, squadre: squadre.data as { id: number; nome: string }[] }
}
type Dati = Awaited<ReturnType<typeof leggi>>

/** Per il Triumvirato: da queste date dipende quando si possono inviare dichiarazioni e contratti. */
export function CalendarioAsta() {
  const { dati, errore, carica } = useDati(leggi)
  return (
    <section>
      <h2>Asta e dichiarazioni</h2>
      {dati ? (
        <ul className="righe">
          {dati.stagioni.map((s) => (
            <li key={s.anno}>
              <details>
                <summary className="riga">
                  <span className="riga-testo">
                    <strong>Stagione {s.nome}</strong>
                    <small>
                      {s.asta_il ? `Asta il ${dataEstesa(s.asta_il)}` : 'Asta senza data'}
                    </small>
                  </span>
                </summary>
                <Modulo stagione={s} squadre={dati.squadre} carica={carica} />
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <StatoLettura errore={errore} carica={carica} />
      )}
    </section>
  )
}

function Modulo(p: {
  stagione: Calendario
  squadre: Dati['squadre']
  carica: () => Promise<unknown>
}) {
  const s = p.stagione
  const [asta, setAsta] = useState(s.asta_il ?? '')
  const [termine, setTermine] = useState(s.dichiarazioni_al ? perCampo(s.dichiarazioni_al) : '')
  const [contratti, setContratti] = useState(s.contratti_al ?? '')
  const [clausole, setClausole] = useState(s.clausole_dal ?? '')
  const [coppa, setCoppa] = useState(String(s.coppa ?? ''))
  const { attesa, esito, esegui } = useAzione(p.carica)
  const passata = s.asta_il !== null && s.asta_il < oggi()
  return (
    <form
      className="dettaglio"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void esegui(async () => {
          await salvaCalendario({
            anno: s.anno,
            asta_il: asta || null,
            dichiarazioni_al: termine || null,
            contratti_al: contratti || null,
            clausole_dal: clausole || null,
            coppa: coppa ? Number(coppa) : null,
          })
          return { fatto: 'Date salvate' }
        })
      }}
    >
      {!passata && (
        <>
          <Campo
            etichetta="Asta principale"
            type="date"
            min={`${s.anno}-01-01`}
            max={`${s.anno}-12-31`}
            required={termine !== '' || contratti !== '' || clausole !== ''}
            value={asta}
            onChange={(e) => setAsta(e.target.value)}
          />
          <Campo
            etichetta="Dichiarazioni 8+3 fino a"
            nota="Di solito a mezzogiorno del giorno dell’asta. Finché è vuoto, nessuno le può inviare."
            type="datetime-local"
            max={asta && `${asta}T23:59`}
            value={termine}
            onChange={(e) => setTermine(e.target.value)}
          />
          <Campo
            etichetta="Vincitrice dell’ultima Coppa"
            nota="Ha uno slot U21 in più nella dichiarazione."
          >
            {(comuni) => (
              <select {...comuni} value={coppa} onChange={(e) => setCoppa(e.target.value)}>
                <option value="">Non ancora indicata</option>
                {p.squadre.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nome}
                  </option>
                ))}
              </select>
            )}
          </Campo>
        </>
      )}
      <Campo
        etichetta="Contratti nuovi fino al"
        nota="Si dichiarano dal giorno dell’asta. Finché è vuoto, nessuno li può dichiarare."
        type="date"
        min={asta}
        value={contratti}
        onChange={(e) => setContratti(e.target.value)}
      />
      <Campo
        etichetta="Clausole rescissorie dal"
        nota="Dopo il mercato di gennaio. Si scelgono e valgono fino al 30 giugno."
        type="date"
        min={asta}
        max={`${s.anno + 1}-06-30`}
        value={clausole}
        onChange={(e) => setClausole(e.target.value)}
      />
      <MostraEsito esito={esito} />
      <button className="pulsante" disabled={attesa}>
        Salva le date
      </button>
    </form>
  )
}
