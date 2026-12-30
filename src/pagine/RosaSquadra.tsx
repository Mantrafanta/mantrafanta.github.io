import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { Budget } from '../componenti/Budget'
import { StatoLettura } from '../componenti/Esito'
import { Etichette, nomeRuolo, Ruoli } from '../componenti/Giocatore'
import { Filtro } from '../componenti/Filtro'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { RoseAggiornate } from '../componenti/RoseAggiornate'
import { scaricaTabella, Tabella, type Colonna } from '../componenti/Tabella'
import { useDati } from '../dati'
import { dataBreve, dataEstesa, numero } from '../formato'
import { leggiFuture, prevedi, type Futura, type InVista, type Vista } from '../prevista'
import {
  leggiRose,
  REPARTI,
  RUOLI,
  type DatiRose,
  type InRosa,
  type Limiti,
  type Reparto,
} from '../rose'
import { useSchermoLargo } from '../schermo'

async function leggi() {
  const [rose, future] = await Promise.all([leggiRose(), leggiFuture()])
  return { ...rose, future }
}

export function RosaSquadra() {
  const id = Number(useParams().squadra)
  const { dati, errore, carica } = useDati(leggi)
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
            <Viste key={id} dati={dati} {...prevedi(dati, squadra, dati.future)} />
          </>
        ) : (
          <div className="scheda">Questa squadra non esiste.</div>
        )}
      </Pagina>
    </>
  )
}

type Dati = DatiRose & { future: Futura[] }

/** La vista sta nell'indirizzo: tornando da una trattativa si ritrova. */
function Viste(p: { dati: Dati; attuale: Vista; prevista: Vista }) {
  const [filtri, setFiltri] = useSearchParams()
  const prevista = filtri.get('vista') === 'prevista'
  return (
    <>
      <div className="schede" role="group" aria-label="Vista">
        <button aria-pressed={!prevista} onClick={() => setFiltri({}, { replace: true })}>
          Attuale
        </button>
        <button
          aria-pressed={prevista}
          onClick={() => setFiltri({ vista: 'prevista' }, { replace: true })}
        >
          Prevista
        </button>
      </div>
      {prevista && <NotaPrevista vista={p.prevista} />}
      <Rosa vista={prevista ? p.prevista : p.attuale} prevista={prevista} dati={p.dati} />
    </>
  )
}

function NotaPrevista({ vista: v }: { vista: Vista }) {
  const quanti = [
    [v.rosa.filter((g) => g.mossa?.tipo === 'In arrivo').length, 'in arrivo'],
    [v.partenze.length, 'in partenza'],
    [v.rosa.filter((g) => g.mossa?.tipo === 'Riscattato').length, 'da riscattare'],
  ].flatMap(([n, testo]) => (n ? [`${n} ${testo}`] : []))
  return (
    <p className="nota-pagina">
      {quanti.length === 0
        ? 'Nessuna trattativa conclusa cambierà questa rosa: è uguale a quella di oggi.'
        : `Dopo le trattative già concluse: ${quanti.join(', ')}. Tocca chi cambia per aprire la sua trattativa.`}
    </p>
  )
}

const CONTRATTI: Record<string, (g: InRosa) => boolean> = {
  'Con contratto': (g) => g.contratto_al !== null,
  'Senza contratto': (g) => g.contratto_al === null,
}
const STATI: Record<string, (g: InVista) => boolean> = {
  'In arrivo': (g) => g.mossa?.tipo === 'In arrivo',
  'In partenza': (g) => g.mossa?.tipo === 'In partenza',
  'In prestito': (g) => g.prestito_al !== null,
  U21: (g) => g.u21 === true,
  'Età da verificare': (g) => g.u21 === null,
  'Fuori listone': (g) => g.serie_a === null,
}

function Rosa({ vista: s, prevista, dati }: { vista: Vista; prevista: boolean; dati: DatiRose }) {
  const largo = useSchermoLargo()
  const [ruolo, setRuolo] = useState('')
  const [contratto, setContratto] = useState('')
  const [stato, setStato] = useState('')
  const filtra = (g: InVista) =>
    (!ruolo || g.ruoli.includes(ruolo)) &&
    (!contratto || CONTRATTI[contratto]!(g)) &&
    (!stato || STATI[stato]!(g))
  const rosa = s.rosa.filter(filtra)
  const ceduti = s.ceduti.filter(filtra)
  const partenze = s.partenze.filter(filtra)

  const nome = (id: number) => dati.squadre.find((x) => x.id === id)?.nome ?? ''
  const prestito = (g: InRosa) =>
    g.prestito_al &&
    `${g.squadra === s.id ? `di ${nome(g.proprietaria)}` : `a ${nome(g.squadra)}`} fino al ${dataEstesa(g.prestito_al)}`
  const mossa = ({ mossa: m }: InVista) =>
    m && `${m.tipo === 'In partenza' ? 'a' : 'da'} ${nome(m.squadra)} dal ${dataEstesa(m.dal)}`
  const comuni = { prestito, mossa, prevista }
  const colonne: Colonna<InVista>[] = [
    {
      nome: 'Giocatore',
      valore: (g) => g.nome,
      mostra: (g) => <Link to={indirizzo(g, prevista)}>{g.nome}</Link>,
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
    {
      nome: 'Trattativa',
      valore: (g) => (g.mossa ? `${g.mossa.tipo}, ${mossa(g)}` : null),
      mostra: (g) =>
        g.mossa && (
          <Link to={`/mercato/${g.mossa.trattativa}`}>{`${g.mossa.tipo}, ${mossa(g)}`}</Link>
        ),
    },
  ]

  return (
    <>
      <Numeri squadra={s} limiti={dati.limiti} />
      <Budget squadra={s} stagione={dati.stagione} />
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
            onClick={() =>
              scaricaTabella(prevista ? `${s.nome} prevista` : s.nome, colonne, [
                ...rosa,
                ...ceduti,
              ])
            }
          >
            Scarica
          </button>
        )}
      </div>
      {rosa.length + ceduti.length + partenze.length === 0 && (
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
              {...comuni}
            />
          ))}
      <Elenco titolo="In partenza" giocatori={partenze} {...comuni} />
      <Elenco titolo="In prestito ad altre squadre" giocatori={ceduti} {...comuni} />
    </>
  )
}

const maiuscola = (testo: string) => testo[0]!.toUpperCase() + testo.slice(1)

/** Nella vista prevista chi cambia apre la sua trattativa. */
const indirizzo = (g: InVista, prevista: boolean) =>
  prevista && g.mossa ? `/mercato/${g.mossa.trattativa}` : `/rose/giocatore/${g.giocatore}`

function Numeri({ squadra: s, limiti }: { squadra: Vista; limiti: Limiti }) {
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

function Elenco(p: {
  titolo: string
  giocatori: InVista[]
  prestito: (g: InRosa) => string | null
  mossa: (g: InVista) => string | undefined
  prevista: boolean
}) {
  if (p.giocatori.length === 0) return null
  return (
    <section>
      <h2>{p.titolo}</h2>
      <ul className="righe">
        {p.giocatori.map((g) => (
          <li key={g.giocatore}>
            <Link className="riga" to={indirizzo(g, p.prevista)}>
              <Ruoli ruoli={g.ruoli} />
              <span className="riga-testo">
                <strong>{g.nome}</strong>
                <small>
                  {g.serie_a && `${g.serie_a}, `}prezzo {g.prezzo}, FVM {g.fvm ?? 'non disponibile'}
                </small>
                {g.prestito_al && <small>In prestito {p.prestito(g)}</small>}
                {g.mossa && (
                  <small>
                    {g.prestito_al ? `Dal ${dataEstesa(g.mossa.dal)}` : maiuscola(p.mossa(g)!)}
                  </small>
                )}
              </span>
              <Etichette g={g} mossa={g.mossa?.tipo} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
