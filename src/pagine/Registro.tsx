import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Filtro } from '../componenti/Filtro'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { scaricaTabella, Tabella, type Colonna } from '../componenti/Tabella'
import { useDati } from '../dati'
import { dataOraAnno } from '../formato'
import {
  leggiNomi,
  leggiRegistro,
  PAGINA,
  pagina,
  PERIODI,
  TIPI_OPERAZIONE,
  type Filtri,
  type Operazione,
} from '../registro'
import { useSchermoLargo } from '../schermo'

export function Registro() {
  const { dati, errore, carica } = useDati(leggiNomi)
  return (
    <>
      <Link className="indietro" to="/altro">
        <Icona nome="indietro" lato={18} /> Altro
      </Link>
      <Pagina titolo="Registro">
        {dati ? <Elenco nomi={dati} /> : <StatoLettura errore={errore} carica={carica} />}
      </Pagina>
    </>
  )
}

const TUTTO: Filtri = { squadra: '', tipo: '', persona: '', periodo: '' }

function Elenco({ nomi }: { nomi: Awaited<ReturnType<typeof leggiNomi>> }) {
  const largo = useSchermoLargo()
  const [filtri, setFiltri] = useState(TUTTO)
  const [voci, setVoci] = useState<Operazione[]>()
  const [altre, setAltre] = useState(false)
  const [errore, setErrore] = useState<string>()
  const [prova, setProva] = useState(0)

  useEffect(() => {
    // Se intanto cambia un filtro, la risposta vecchia non serve più.
    let valida = true
    leggiRegistro(filtri).then(
      (trovate) => {
        if (!valida) return
        setVoci(trovate)
        setAltre(trovate.length === PAGINA)
        setErrore(undefined)
      },
      (e: Error) => valida && setErrore(e.message),
    )
    return () => {
      valida = false
    }
  }, [filtri, prova])

  async function continua() {
    setAltre(false)
    try {
      const trovate = await leggiRegistro(filtri, voci!.at(-1)!.id)
      setVoci((prima) => [...prima!, ...trovate])
      setAltre(trovate.length === PAGINA)
      setErrore(undefined)
    } catch (e) {
      setErrore((e as Error).message)
      setAltre(true)
    }
  }
  async function scarica() {
    try {
      scaricaTabella('registro', DA_SCARICARE, await leggiRegistro(filtri, undefined, 5000))
    } catch (e) {
      setErrore((e as Error).message)
    }
  }
  const filtro = (chiave: keyof Filtri) => ({
    valore: filtri[chiave],
    cambia: (valore: string) => setFiltri({ ...filtri, [chiave]: valore }),
  })
  return (
    <>
      <p className="nota-pagina">
        Chi ha fatto che cosa, e quando. Niente si cancella: una correzione è una riga nuova.
      </p>
      <div className="filtri">
        <Filtro
          nome="Squadra"
          {...filtro('squadra')}
          voci={[...nomi.squadre.keys()]}
          mostra={(id) => nomi.squadre.get(id)!}
        />
        <Filtro
          nome="Tipo"
          {...filtro('tipo')}
          voci={Object.keys(TIPI_OPERAZIONE)}
          mostra={(t) => TIPI_OPERAZIONE[t as Operazione['tipo']]}
        />
        <Filtro
          nome="Persona"
          {...filtro('persona')}
          voci={[...nomi.persone.keys()]}
          mostra={(id) => nomi.persone.get(id)!}
        />
        <Filtro nome="Periodo" {...filtro('periodo')} voci={Object.keys(PERIODI)} />
      </div>
      {!voci ? (
        <StatoLettura errore={errore} carica={async () => setProva(prova + 1)} />
      ) : (
        <>
          {errore && <MostraEsito esito={{ errore }} />}
          {voci.length === 0 ? (
            <div className="scheda">
              {filtri === TUTTO
                ? 'Ancora nessuna operazione.'
                : 'Nessuna operazione con questi filtri.'}
            </div>
          ) : largo ? (
            <Tabella titolo="Registro" colonne={COLONNE} righe={voci} chiave={(o) => o.id} />
          ) : (
            <ul className="righe">
              {voci.map((o) => (
                <Voce key={o.id} o={o} />
              ))}
            </ul>
          )}
          <div className="azioni conferma">
            {altre && (
              <button className="pulsante secondario" onClick={() => void continua()}>
                Mostra le precedenti
              </button>
            )}
            {largo && voci.length > 0 && (
              <button className="pulsante secondario" onClick={() => void scarica()}>
                Scarica la tabella
              </button>
            )}
          </div>
        </>
      )}
    </>
  )
}

const CHI = 'Senza autore'
const cambio = (o: Operazione) =>
  o.prima && o.dopo ? `Da ${o.prima} a ${o.dopo}` : (o.dopo ?? (o.prima && `Era ${o.prima}`))

const COLONNE: Colonna<Operazione>[] = [
  { nome: 'Quando', valore: (o) => o.quando, mostra: (o) => dataOraAnno(o.quando) },
  {
    nome: 'Operazione',
    valore: (o) => o.titolo,
    mostra: (o) => {
      const a = pagina(o)
      return a ? <Link to={a}>{o.titolo}</Link> : o.titolo
    },
  },
  { nome: 'Dettaglio', valore: (o) => o.testo },
  { nome: 'Prima', valore: (o) => o.prima },
  { nome: 'Dopo', valore: (o) => o.dopo },
  { nome: 'Motivo', valore: (o) => o.motivo },
  { nome: 'Chi', valore: (o) => o.chi ?? CHI },
]
const DA_SCARICARE = [
  { nome: 'Quando', valore: (o: Operazione) => dataOraAnno(o.quando) },
  ...COLONNE.slice(1),
]

function Voce({ o }: { o: Operazione }) {
  const a = pagina(o)
  const contenuto = (
    <>
      <span className="riga-testo">
        <strong>{o.titolo}</strong>
        {o.testo && <small>{o.testo}</small>}
        {cambio(o) && <small>{cambio(o)}</small>}
        {o.motivo && <small>Motivo: {o.motivo}</small>}
        <small>
          {o.chi ?? CHI}, {dataOraAnno(o.quando)}
        </small>
      </span>
      {a && <Icona nome="avanti" lato={18} />}
    </>
  )
  return a ? (
    <li>
      <Link className="riga" to={a}>
        {contenuto}
      </Link>
    </li>
  ) : (
    <li className="riga">{contenuto}</li>
  )
}
