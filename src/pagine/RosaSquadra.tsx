import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { StatoLettura } from '../componenti/Esito'
import { Etichette, nomeRuolo, Ruoli } from '../componenti/Giocatore'
import { Filtro } from '../componenti/Filtro'
import { Icona } from '../componenti/Icona'
import { Numeri } from '../componenti/Numeri'
import { Pagina } from '../componenti/Pagina'
import { RoseAggiornate } from '../componenti/RoseAggiornate'
import { scaricaTabella, Tabella, type Colonna } from '../componenti/Tabella'
import { Stemma } from '../componenti/Stemma'
import { useDati } from '../dati'
import { dataEstesa, numero } from '../formato'
import {
  leggiRose,
  originePer,
  REPARTI,
  RUOLI,
  valorePer,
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
      <Pagina
        titolo={squadra?.nome ?? 'Rosa'}
        figura={squadra && <Stemma id={id} nome={squadra.nome} lato={64} />}
        sotto={id === mia ? 'La tua squadra' : (squadra?.presidente ?? 'Senza presidente nell’app')}
        evidenza={squadra && <NumeriRosa squadra={squadra} limiti={dati!.limiti} />}
      >
        {!dati ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : squadra ? (
          <>
            <RoseAggiornate il={dati.aggiornate} />
            {id === mia && (
              <p className="sottotitolo">
                <Link to="/altro/stemma" state={{ rosa: true }}>
                  Cambia stemma
                </Link>
              </p>
            )}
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
    {
      nome: 'Valore',
      valore: (g) => valorePer(s.id, g),
      mostra: (g) => <strong>{numero(valorePer(s.id, g))}</strong>,
    },
    { nome: 'Tipo di valore', valore: (g) => originePer(s.id, g) },
    { nome: 'Ultimo FVM', valore: (g) => g.fvm, mostra: (g) => g.fvm ?? '–' },
    {
      nome: 'Contratto',
      valore: (g) => g.contratto_anni && `${g.contratto_anni} ANNI`,
    },
    { nome: 'Prestito', valore: prestito },
    { nome: 'U21', valore: (g) => (g.u21 === null ? 'da verificare' : g.u21 ? 'sì' : 'no') },
  ]

  return (
    <>
      {s.fuoriLimite.length > 0 && (
        <Avviso tono="errore" titolo="Rosa fuori limite">
          {s.fuoriLimite.join('. ')}
        </Avviso>
      )}
      <Composizione rosa={s.rosa} />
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
              squadra={s.id}
              titolo={REPARTI[r]}
              giocatori={rosa.filter((g) => g.reparto === r)}
              prestito={prestito}
            />
          ))}
      <Elenco
        squadra={s.id}
        titolo="In prestito ad altre squadre"
        giocatori={ceduti}
        prestito={prestito}
      />
    </>
  )
}

function NumeriRosa({ squadra: s, limiti }: { squadra: Squadra; limiti: Limiti }) {
  const tono = (ok: boolean) => (ok ? 'ok' : 'errore')
  return (
    <Numeri
      voci={[
        {
          nome: 'Giocatori',
          valore: `${s.rosa.length}/${limiti.rosa_max}`,
          parte: s.rosa.length / limiti.rosa_max,
          tono: tono(s.rosa.length >= limiti.rosa_min && s.rosa.length <= limiti.rosa_max),
        },
        {
          nome: 'Portieri',
          valore: String(s.portieri),
          tono: tono(s.portieri >= limiti.portieri_min),
        },
        { nome: 'Valore rosa', valore: numero(s.valore) },
      ]}
    />
  )
}

const COMPOSIZIONE: Record<Reparto, [colore: string, breve: string]> = {
  P: ['porta', 'Portieri'],
  D: ['difesa', 'Difensori'],
  C: ['centro', 'Centrocampo'],
  A: ['attacco', 'Attaccanti'],
}

/** Quanti giocatori per reparto, con gli stessi colori dei ruoli. */
function Composizione({ rosa }: { rosa: InRosa[] }) {
  const voci = (Object.keys(COMPOSIZIONE) as Reparto[]).map(
    (r) => [...COMPOSIZIONE[r], rosa.filter((g) => g.reparto === r).length] as const,
  )
  if (rosa.length === 0) return null
  return (
    <div className="scheda composizione">
      <div aria-hidden="true">
        {voci.map(([colore, , quanti]) => (
          <span key={colore} className={`ruolo-${colore}`} style={{ flexGrow: quanti }} />
        ))}
      </div>
      <ul>
        {voci.map(([colore, nome, quanti]) => (
          <li key={colore}>
            <i className={`ruolo-${colore}`} />
            <strong>{quanti}</strong> {nome}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Elenco(p: {
  squadra: number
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
                {g.serie_a && <small>{g.serie_a}</small>}
                {g.prestito_al && <small>In prestito {p.prestito(g)}</small>}
                <Etichette g={g} />
              </span>
              <span className="riga-numero">
                <strong>{numero(valorePer(p.squadra, g))} cr</strong>
                <small>{originePer(p.squadra, g)}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
