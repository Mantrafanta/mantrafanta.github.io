import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { ConfermaPerTutti } from '../componenti/ConfermaPerTutti'
import { ConMotivo } from '../componenti/ConMotivo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Passi } from '../componenti/Passi'
import { useAzione, useDati } from '../dati'
import {
  chiudiFase,
  DOVE,
  leggiStagione,
  riapriFase,
  segnaVoce,
  type DatiStagione,
  type VoceFase,
} from '../stagione'
import { SoloGestione } from './SoloAdmin'

export function Stagione() {
  return (
    <SoloGestione titolo="Stagione">
      <Lettura />
    </SoloGestione>
  )
}

const CHI = { admin: 'admin', triumvirato: 'Triumvirato', squadre: 'squadre' }

function Lettura() {
  const { dati, errore, carica } = useDati(leggiStagione)
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  return <Contenuto dati={dati} carica={carica} />
}

function Contenuto({ dati, carica }: { dati: DatiStagione; carica: () => Promise<unknown> }) {
  const { triumvirato } = useUtente()
  const posto = dati.fasi.findIndex((f) => f.fase === dati.attuale)
  const fase = dati.fasi[posto]!
  const voci = dati.voci!
  const aperte = voci.filter((v) => !v.fatto).length
  const ultima = posto === dati.fasi.length - 1
  return (
    <>
      <Passi passo={posto + 1} di={dati.fasi.length} cosa="Fase" nome={fase.nome} />
      <div className="colonne">
        <div>
          <ul className="righe">
            {voci.map((v) => (
              <Voce key={`${dati.attuale}-${v.voce}`} v={v} dati={dati} carica={carica} />
            ))}
          </ul>
          {dati.effetti!.length > 0 && (
            <section>
              <h2>Che cosa succede quando si chiude</h2>
              <ul className="righe">
                {dati.effetti!.map((e) => (
                  <li key={e.titolo} className="riga">
                    <span className="riga-testo">
                      <strong>{e.titolo}</strong>
                      <small>{e.testo}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!triumvirato ? (
            <p className="nota">La fase la chiude il Triumvirato.</p>
          ) : aperte > 0 ? (
            <button className="pulsante largo conferma" disabled>
              Chiudi la fase: {aperte === 1 ? 'manca 1 voce' : `mancano ${aperte} voci`}
            </button>
          ) : (
            <ConfermaPerTutti
              key={dati.attuale}
              apri={ultima ? 'Chiudi la stagione' : 'Chiudi la fase'}
              nota="Tutte le voci sono a posto."
              avvertenza={
                ultima
                  ? 'Comincia la stagione nuova. Si può tornare indietro solo finché non si registra niente di nuovo.'
                  : `Si passa a «${dati.fasi[posto + 1]!.nome}». Se serve, si può riaprire.`
              }
              azione={() => chiudiFase(dati)}
              carica={carica}
            />
          )}
        </div>
        <section>
          <h2>Le fasi della stagione {dati.nome}</h2>
          <ul className="righe">
            {dati.fasi.map((f) => (
              <li
                key={f.fase}
                className={`riga${f.chiusa_il || f === fase ? '' : ' spenta'}`}
                aria-current={f === fase ? 'step' : undefined}
              >
                <Icona nome={f.chiusa_il ? 'fatto' : 'orologio'} lato={22} />
                <span className="riga-testo">
                  <strong>{f.nome}</strong>
                  <small>{f.quando}</small>
                </span>
                {f === fase && <span className="etichetta tono-info">Adesso</span>}
              </li>
            ))}
          </ul>
          {triumvirato && dati.riapribile && (
            <ConMotivo
              key={dati.attuale}
              apri="Riapri l’ultima fase chiusa"
              conferma="Sì, riapri"
              domanda="Perché la riapri?"
              nota="Resta scritto nel registro."
              azione={riapriFase}
              carica={carica}
            />
          )}
        </section>
      </div>
    </>
  )
}

function Voce(p: { v: VoceFase; dati: DatiStagione; carica: () => Promise<unknown> }) {
  const { v } = p
  const { admin, triumvirato } = useUtente()
  const { attesa, esito, esegui } = useAzione(p.carica)
  const dove = DOVE[v.voce]
  const tocca = v.chi === 'admin' ? admin : triumvirato
  const riga = (
    <>
      <Icona nome={v.fatto ? 'fatto' : 'orologio'} lato={22} />
      <span className="riga-testo">
        <strong>{v.titolo}</strong>
        <small>{v.eccezione ? `Segnata a posto: ${v.eccezione}` : v.nota}</small>
      </span>
      {!v.fatto && <span className="etichetta tono-avviso">{CHI[v.chi]}</span>}
    </>
  )
  if (v.fatto && !v.eccezione) return <li className="riga">{riga}</li>
  return (
    <li>
      <details>
        <summary className="riga">{riga}</summary>
        <div className="dettaglio">
          {dove && (tocca || dove.a === '/rose') && (
            <Link className="pulsante" to={dove.a}>
              Apri {dove.nome}
            </Link>
          )}
          {!tocca && v.chi !== 'squadre' && (
            <p>Se ne occupa {v.chi === 'admin' ? 'l’admin' : 'il Triumvirato'}.</p>
          )}
          {v.indispensabile ? (
            <p>Senza questa voce i conti della stagione nuova sarebbero sbagliati.</p>
          ) : !triumvirato ? null : v.eccezione ? (
            <button
              className="pulsante secondario"
              disabled={attesa}
              onClick={() =>
                void esegui(async () => {
                  await segnaVoce(p.dati, v.voce, null)
                  return {}
                })
              }
            >
              Togli il segno
            </button>
          ) : (
            <ConMotivo
              apri="Segna a posto"
              conferma="Sì, è a posto"
              domanda="Perché va bene così?"
              nota="Per esempio: quest’anno non serve, o è già stato fatto su Leghe."
              azione={(motivo) => segnaVoce(p.dati, v.voce, motivo)}
              carica={p.carica}
            />
          )}
          <MostraEsito esito={esito} />
        </div>
      </details>
    </li>
  )
}
