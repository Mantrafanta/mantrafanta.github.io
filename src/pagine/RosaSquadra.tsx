import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { StatoLettura } from '../componenti/Esito'
import { Etichette, nomeRuolo, Ruoli } from '../componenti/Giocatore'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { RoseAggiornate } from '../componenti/RoseAggiornate'
import { scaricaTabella, Tabella, type Colonna } from '../componenti/Tabella'
import { useDati } from '../dati'
import { conSegno, dataBreve, dataEstesa, numero } from '../formato'
import {
  leggiMovimenti,
  leggiRose,
  REPARTI,
  RUOLI,
  type DatiRose,
  type InRosa,
  type Limiti,
  type Reparto,
  type Squadra,
} from '../rose'
import { useSchermoLargo } from '../schermo'

export function RosaSquadra() {
  const id = Number(useParams().squadra)
  const { dati, errore, carica } = useDati(leggiRose)
  const mia = useUtente().squadra?.id
  const squadra = dati?.squadre.find((s) => s.id === id)
  return (
    <>
      <Link className="indietro" to="/rose">
        <Icona nome="indietro" lato={18} /> Rose
      </Link>
      <Pagina titolo={squadra?.nome ?? 'Rosa'}>
        {!dati ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : squadra ? (
          <>
            <p className="sottotitolo">
              {id === mia ? 'La tua squadra' : (squadra.presidente ?? 'Senza presidente nell’app')}
            </p>
            <RoseAggiornate il={dati.aggiornate} />
            <Rosa key={id} squadra={squadra} dati={dati} />
          </>
        ) : (
          <div className="scheda">Questa squadra non esiste.</div>
        )}
      </Pagina>
    </>
  )
}

const CONTRATTI: Record<string, (g: InRosa) => boolean> = {
  'Con contratto': (g) => g.contratto_al !== null,
  'Senza contratto': (g) => g.contratto_al === null,
}
const STATI: Record<string, (g: InRosa) => boolean> = {
  'In prestito': (g) => g.prestito_al !== null,
  U21: (g) => g.u21 === true,
  'Età da verificare': (g) => g.u21 === null,
  'Fuori listone': (g) => g.serie_a === null,
}

function Rosa({ squadra: s, dati }: { squadra: Squadra; dati: DatiRose }) {
  const largo = useSchermoLargo()
  const [ruolo, setRuolo] = useState('')
  const [contratto, setContratto] = useState('')
  const [stato, setStato] = useState('')
  const filtra = (g: InRosa) =>
    (!ruolo || g.ruoli.includes(ruolo)) &&
    (!contratto || CONTRATTI[contratto]!(g)) &&
    (!stato || STATI[stato]!(g))
  const rosa = s.rosa.filter(filtra)
  const ceduti = s.ceduti.filter(filtra)

  const nome = (id: number) => dati.squadre.find((x) => x.id === id)?.nome ?? ''
  const prestito = (g: InRosa) =>
    g.prestito_al &&
    `${g.squadra === s.id ? `di ${nome(g.proprietaria)}` : `a ${nome(g.squadra)}`} fino al ${dataEstesa(g.prestito_al)}`
  const colonne: Colonna<InRosa>[] = [
    {
      nome: 'Giocatore',
      valore: (g) => g.nome,
      mostra: (g) => <Link to={`/rose/giocatore/${g.giocatore}`}>{g.nome}</Link>,
    },
    {
      nome: 'Ruoli',
      valore: (g) => g.ruoli.map(nomeRuolo).join(', '),
      mostra: (g) => <Ruoli ruoli={g.ruoli} />,
    },
    { nome: 'Serie A', valore: (g) => g.serie_a ?? 'fuori listone' },
    { nome: 'Prezzo', valore: (g) => g.prezzo },
    { nome: 'FVM', valore: (g) => g.fvm, mostra: (g) => g.fvm ?? '–' },
    {
      nome: 'Contratto',
      valore: (g) => g.contratto_al,
      mostra: (g) => g.contratto_al && dataBreve(g.contratto_al),
    },
    { nome: 'Prestito', valore: prestito },
    { nome: 'U21', valore: (g) => (g.u21 === null ? 'da verificare' : g.u21 ? 'sì' : 'no') },
  ]

  return (
    <>
      <Numeri squadra={s} limiti={dati.limiti} />
      <Saldo squadra={s} stagione={dati.stagione} />
      <div className="filtri">
        <Filtro nome="Ruolo" valore={ruolo} cambia={setRuolo} voci={RUOLI} mostra={nomeRuolo} />
        <Filtro
          nome="Contratto"
          valore={contratto}
          cambia={setContratto}
          voci={Object.keys(CONTRATTI)}
        />
        <Filtro nome="Stato" valore={stato} cambia={setStato} voci={Object.keys(STATI)} />
        {largo && (
          <button
            className="pulsante secondario"
            onClick={() => scaricaTabella(s.nome, colonne, [...rosa, ...ceduti])}
          >
            Scarica
          </button>
        )}
      </div>
      {rosa.length + ceduti.length === 0 && (
        <div className="scheda">Nessun giocatore con questi filtri.</div>
      )}
      {largo
        ? rosa.length > 0 && (
            <Tabella titolo="Rosa" colonne={colonne} righe={rosa} chiave={(g) => g.giocatore} />
          )
        : (Object.keys(REPARTI) as Reparto[]).map((r) => (
            <Elenco
              key={r}
              titolo={REPARTI[r]}
              giocatori={rosa.filter((g) => g.reparto === r)}
              prestito={prestito}
            />
          ))}
      <Elenco titolo="In prestito ad altre squadre" giocatori={ceduti} prestito={prestito} />
    </>
  )
}

function Numeri({ squadra: s, limiti }: { squadra: Squadra; limiti: Limiti }) {
  const tono = (ok: boolean) => (ok ? 'tono-ok' : 'tono-errore')
  return (
    <>
      <dl className="numeri">
        <div className={tono(s.rosa.length >= limiti.rosa_min && s.rosa.length <= limiti.rosa_max)}>
          <dt>Giocatori</dt>
          <dd>
            {s.rosa.length}/{limiti.rosa_max}
          </dd>
        </div>
        <div className={tono(s.portieri >= limiti.portieri_min)}>
          <dt>Portieri</dt>
          <dd>{s.portieri}</dd>
        </div>
        <div>
          <dt>Valore rosa</dt>
          <dd>{numero(s.valore)}</dd>
        </div>
      </dl>
      {s.fuoriLimite.length > 0 && (
        <Avviso tono="errore" titolo="Rosa fuori limite">
          {s.fuoriLimite.join('. ')}
        </Avviso>
      )}
    </>
  )
}

/** Il totale si apre e mostra i movimenti che lo compongono, letti solo quando servono. */
function Saldo({ squadra, stagione }: { squadra: Squadra; stagione: number }) {
  const [aperto, setAperto] = useState(false)
  return (
    <details className="righe saldo" onToggle={(e) => setAperto(e.currentTarget.open)}>
      <summary className="riga">
        <span className="riga-testo">
          <strong>Saldo crediti</strong>
          <small>Crediti delle trattative di questa stagione</small>
        </span>
        <strong>{conSegno(squadra.saldo)}</strong>
      </summary>
      {aperto && <Movimenti squadra={squadra.id} stagione={stagione} />}
    </details>
  )
}

function Movimenti({ squadra, stagione }: { squadra: number; stagione: number }) {
  const leggi = useCallback(() => leggiMovimenti(squadra, stagione), [squadra, stagione])
  const { dati, errore, carica } = useDati(leggi)
  if (!dati) return <StatoLettura errore={errore} carica={carica} />
  if (dati.length === 0) return <p className="riga">Nessun movimento.</p>
  return (
    <ul className="movimenti">
      {dati.map((m) => (
        <li key={m.id} className="riga">
          <span className="riga-testo">
            {m.descrizione}
            <small>{[dataBreve(m.data), m.operazione].filter(Boolean).join(' · ')}</small>
          </span>
          <strong>{conSegno(m.importo)}</strong>
        </li>
      ))}
    </ul>
  )
}

function Filtro(p: {
  nome: string
  valore: string
  cambia: (valore: string) => void
  voci: string[]
  mostra?: (voce: string) => string
}) {
  return (
    <select
      aria-label={p.nome}
      value={p.valore}
      data-attivo={p.valore !== '' || undefined}
      onChange={(e) => p.cambia(e.target.value)}
    >
      <option value="">{p.nome}</option>
      {p.voci.map((v) => (
        <option key={v} value={v}>
          {p.mostra?.(v) ?? v}
        </option>
      ))}
    </select>
  )
}

function Elenco(p: {
  titolo: string
  giocatori: InRosa[]
  prestito: (g: InRosa) => string | null
}) {
  if (p.giocatori.length === 0) return null
  return (
    <section>
      <h2>{p.titolo}</h2>
      <ul className="righe">
        {p.giocatori.map((g) => (
          <li key={g.giocatore}>
            <Link className="riga" to={`/rose/giocatore/${g.giocatore}`}>
              <Ruoli ruoli={g.ruoli} />
              <span className="riga-testo">
                <strong>{g.nome}</strong>
                <small>
                  {g.serie_a && `${g.serie_a}, `}prezzo {g.prezzo}, FVM {g.fvm ?? 'non disponibile'}
                </small>
                {g.prestito_al && <small>In prestito {p.prestito(g)}</small>}
              </span>
              <Etichette g={g} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
