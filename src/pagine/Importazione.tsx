import { useRef, useState, type ChangeEvent } from 'react'
import { Avviso } from '../componenti/Avviso'
import { Riga, Sezione } from '../componenti/Righe'
import { impronta, leggiFogli } from '../importazione/file'
import { riconosci, TIPI, type Letto } from '../importazione/riconosci'
import { AnteprimaCalendario } from './AnteprimaCalendario'
import { AnteprimaClassifica } from './AnteprimaClassifica'
import { AnteprimaLista } from './AnteprimaLista'
import { AnteprimaRose } from './AnteprimaRose'
import { SoloAdmin } from './SoloAdmin'
import { StoricoCaricamenti } from './StoricoCaricamenti'

export function Importazione() {
  return (
    <SoloAdmin titolo="Importazione">
      <Caricamento />
    </SoloAdmin>
  )
}

type Stato =
  | { fase: 'scelta'; errore?: string; fatto?: string }
  | { fase: 'lettura' }
  | { fase: 'letto'; nome: string; impronta: string; letto: Letto }

function Caricamento() {
  const [stato, setStato] = useState<Stato>({ fase: 'scelta' })
  const campo = useRef<HTMLInputElement>(null)

  async function leggi(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // Così si può scegliere di nuovo lo stesso file, dopo averlo corretto.
    e.target.value = ''
    if (!file) return
    setStato({ fase: 'lettura' })
    try {
      const letto = riconosci(await leggiFogli(file))
      setStato({ fase: 'letto', nome: file.name, impronta: await impronta(file), letto })
    } catch (errore) {
      setStato({ fase: 'scelta', errore: (errore as Error).message })
    }
  }

  const pronto = stato.fase === 'letto' && stato.letto.errori.length === 0 ? stato : null
  const comuni = pronto && {
    nome: pronto.nome,
    impronta: pronto.impronta,
    fatto: (riassunto: string) => setStato({ fase: 'scelta', fatto: riassunto }),
  }
  return (
    <>
      <div role="status">
        {stato.fase === 'letto' && <Contenuto nome={stato.nome} letto={stato.letto} />}
        {stato.fase === 'scelta' && stato.errore && (
          <Avviso tono="errore" titolo="File non riconosciuto">
            {stato.errore}
          </Avviso>
        )}
        {stato.fase === 'scelta' && stato.fatto && (
          <Avviso tono="ok" titolo="File caricato">
            {stato.fatto}.
          </Avviso>
        )}
      </div>
      {comuni && pronto?.letto.tipo === 'lista' && (
        <AnteprimaLista key={pronto.impronta} {...comuni} lista={pronto.letto.giocatori} />
      )}
      {comuni && pronto?.letto.tipo === 'rose' && (
        <AnteprimaRose key={pronto.impronta} {...comuni} rose={pronto.letto.squadre} />
      )}
      {comuni && pronto?.letto.tipo === 'classifica' && (
        <AnteprimaClassifica key={pronto.impronta} {...comuni} classifica={pronto.letto.squadre} />
      )}
      {comuni && pronto?.letto.tipo === 'calendario' && (
        <AnteprimaCalendario key={pronto.impronta} {...comuni} {...pronto.letto} />
      )}
      {stato.fase !== 'letto' && <QualiFile />}
      <div className="scelta-file">
        <input
          ref={campo}
          type="file"
          accept=".xlsx,.csv"
          aria-label="File da controllare"
          hidden
          onChange={(e) => void leggi(e)}
        />
        <button
          className={`pulsante largo${stato.fase === 'letto' ? ' secondario' : ''}`}
          disabled={stato.fase === 'lettura'}
          onClick={() => campo.current?.click()}
        >
          {stato.fase === 'lettura'
            ? 'Un momento…'
            : stato.fase === 'letto'
              ? 'Scegli un altro file'
              : 'Scegli un file'}
        </button>
        {stato.fase !== 'letto' && (
          <small className="nota">Prima di salvare vedi che cosa cambia, e confermi tu.</small>
        )}
      </div>
      {stato.fase === 'scelta' && <StoricoCaricamenti />}
    </>
  )
}

function QualiFile() {
  return (
    <>
      <Sezione titolo="Quali file">
        <Voce titolo="Lista calciatori" nota="Prima di ogni file delle rose" />
        <Voce titolo="Rose" nota="Dopo ogni asta o mercato online" />
        <Voce titolo="Classifica" nota="A gennaio e a giugno" />
        <Voce
          titolo="Calendario"
          nota="Al posto della classifica, se a gennaio si è già giocato dell'altro"
        />
      </Sezione>
      <Sezione titolo="Dove si scaricano">
        <Riga
          icona="esterno"
          titolo="Leghe Fantacalcio"
          nota="Il tipo di file lo riconosce l'app"
          a="https://leghe.fantacalcio.it/mantrafanta"
        />
      </Sezione>
    </>
  )
}

function Voce({ titolo, nota }: { titolo: string; nota: string }) {
  return (
    <li className="riga">
      <span className="riga-testo">
        <strong>{titolo}</strong>
        <small>{nota}</small>
      </span>
    </li>
  )
}

function Contenuto({ nome, letto }: { nome: string; letto: Letto }) {
  const { errori, avvisi } = letto
  return (
    <>
      <div className="scheda">
        <p>
          <strong>{TIPI[letto.tipo]}</strong>
          <br />
          {nome}
        </p>
        <p>{riassunto(letto)}</p>
      </div>
      {errori.length > 0 ? (
        <Avviso
          tono="errore"
          titolo={errori.length === 1 ? '1 errore nel file' : `${errori.length} errori nel file`}
        >
          <Elenco voci={errori} />
        </Avviso>
      ) : (
        <Avviso tono="ok" titolo="Il file è completo e leggibile" />
      )}
      {avvisi.length > 0 && (
        <Avviso titolo="Da sapere">
          <Elenco voci={avvisi} />
        </Avviso>
      )}
      {errori.length > 0 && <Squadre letto={letto} />}
    </>
  )
}

const quanti = (n: number, uno: string, molti: string) => `${n} ${n === 1 ? uno : molti}`

function riassunto(letto: Letto) {
  switch (letto.tipo) {
    case 'lista':
      return quanti(letto.giocatori.length, 'giocatore', 'giocatori')
    case 'rose': {
      const righe = letto.squadre.reduce((t, s) => t + s.giocatori.length, 0)
      return `${quanti(letto.squadre.length, 'squadra', 'squadre')}, ${quanti(righe, 'giocatore', 'giocatori')}`
    }
    case 'classifica':
      return `${quanti(letto.squadre.length, 'squadra', 'squadre')}, ${quanti(
        Math.max(0, ...letto.squadre.map((s) => s.giocate)),
        'giornata giocata',
        'giornate giocate',
      )}`
    case 'calendario':
      return quanti(letto.partite.length, 'partita giocata', 'partite giocate')
  }
}

/** I primi bastano a capire che cosa non va: di solito un errore si ripete uguale su ogni riga. */
function Elenco({ voci }: { voci: string[] }) {
  const VISIBILI = 10
  return (
    <ul className="istruzioni">
      {voci.slice(0, VISIBILI).map((v, i) => (
        <li key={i}>{v}</li>
      ))}
      {voci.length > VISIBILI && <li>e altri {voci.length - VISIBILI}</li>}
    </ul>
  )
}

function Squadre({ letto }: { letto: Letto }) {
  const righe =
    letto.tipo === 'rose'
      ? letto.squadre.map((s) => ({
          nome: s.nome,
          nota: `${quanti(s.giocatori.length, 'giocatore', 'giocatori')}, valore ${s.giocatori.reduce((t, g) => t + g.costo, 0)}`,
        }))
      : letto.tipo === 'classifica'
        ? letto.squadre.map((s) => ({
            nome: `${s.posizione}. ${s.squadra}`,
            nota: `${quanti(s.gol, 'gol', 'gol')}, ${quanti(s.pareggiate, 'pareggio', 'pareggi')}, ${quanti(s.perse, 'sconfitta', 'sconfitte')}`,
          }))
        : []
  if (righe.length === 0) return null
  return (
    <Sezione titolo="Che cosa c'è nel file">
      {righe.map((r, i) => (
        <Voce key={i} titolo={r.nome} nota={r.nota} />
      ))}
    </Sezione>
  )
}
