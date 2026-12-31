import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Avviso } from '../componenti/Avviso'
import { Riga, Sezione } from '../componenti/Righe'
import { impronta, leggiFogli } from '../importazione/file'
import { mettiInFila, type Passo } from '../importazione/fila'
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
  /** Si conferma un passo alla volta, sempre il primo. */
  | { fase: 'letto'; passi: Passo[]; fatti: string[] }

function Caricamento() {
  const [stato, setStato] = useState<Stato>({ fase: 'scelta' })
  const campo = useRef<HTMLInputElement>(null)

  const passo = stato.fase === 'letto' ? stato.passi[0]! : null
  const inizio = useRef<HTMLDivElement>(null)
  // Dopo una conferma in fondo alla pagina, il passo successivo si legge dall'inizio.
  const fatti = stato.fase === 'letto' ? stato.fatti.length : 0
  useEffect(() => {
    if (fatti > 0) inizio.current?.scrollIntoView?.({ block: 'center' })
  }, [fatti])

  async function leggi(e: ChangeEvent<HTMLInputElement>) {
    const scelti = [...(e.target.files ?? [])]
    // Così si può scegliere di nuovo lo stesso file, dopo averlo corretto.
    e.target.value = ''
    if (scelti.length === 0) return
    setStato({ fase: 'lettura' })
    try {
      const letti: Passo[] = []
      for (const file of scelti) {
        try {
          const letto = riconosci(await leggiFogli(file))
          letti.push({ nome: file.name, impronta: await impronta(file), letto })
        } catch (errore) {
          const { message } = errore as Error
          throw new Error(scelti.length > 1 ? `${file.name}: ${message}` : message, {
            cause: errore,
          })
        }
      }
      setStato({ fase: 'letto', passi: mettiInFila(letti), fatti: [] })
    } catch (errore) {
      setStato({ fase: 'scelta', errore: (errore as Error).message })
    }
  }

  function avanti(riassunto: string, conFvm = false) {
    if (stato.fase !== 'letto') return
    const restano = stato.passi.slice(1)
    // A giugno e prima dell'asta di agosto le rose stanno per cambiare: si confrontano con la lista di dopo.
    const passi = conFvm
      ? restano.filter((p) => p.letto.tipo !== 'rose' || !p.letto.presenti)
      : restano
    const tutti = [...stato.fatti, riassunto]
    setStato(
      passi.length > 0
        ? { fase: 'letto', passi, fatti: tutti }
        : { fase: 'scelta', fatto: tutti.join('. ') },
    )
  }

  const pronto = passo && passo.letto.errori.length === 0 ? passo : null
  const comuni = pronto && { nome: pronto.nome, impronta: pronto.impronta, fatto: avanti }
  return (
    <>
      <div role="status" ref={inizio}>
        {stato.fase === 'letto' && stato.fatti.length > 0 && (
          <Avviso tono="ok" titolo="Salvato. Ora il prossimo passo">
            {stato.fatti.join('. ')}.
          </Avviso>
        )}
        {stato.fase === 'letto' && (
          <Contenuto
            nome={passo!.nome}
            letto={passo!.letto}
            dopo={stato.passi.slice(1).map((p) => TIPI[p.letto.tipo])}
          />
        )}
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
        <AnteprimaRose
          key={pronto.impronta}
          {...comuni}
          rose={pronto.letto.squadre}
          presenti={pronto.letto.presenti}
        />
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
          multiple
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
              ? 'Scegli altri file'
              : 'Scegli i file'}
        </button>
        {stato.fase !== 'letto' && (
          <small className="nota">
            Anche più di uno insieme: l'ordine lo mette l'app. Prima di salvare vedi che cosa
            cambia.
          </small>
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
        <Voce
          titolo="Lista calciatori"
          nota="Basta questa: scaricata dalla Lega contiene anche le rose"
        />
        <Voce titolo="Rose" nota="Solo per i prestiti nuovi, o se la lista non ha le squadre" />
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

function Contenuto({ nome, letto, dopo }: { nome: string; letto: Letto; dopo: string[] }) {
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
        {dopo.length > 0 && <p>Dopo la conferma: {dopo.join(', ')}</p>}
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
