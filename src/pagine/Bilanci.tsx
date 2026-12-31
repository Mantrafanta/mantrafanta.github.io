import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { leggiBilanci, type Bilancio, type DatiBilanci } from '../bilanci'
import { Avviso } from '../componenti/Avviso'
import { StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Numeri } from '../componenti/Numeri'
import { Pagina } from '../componenti/Pagina'
import { Stemma } from '../componenti/Stemma'
import { Tabella, type Colonna } from '../componenti/Tabella'
import { useDati } from '../dati'
import { conSegno, dataEstesa, numero } from '../formato'
import { useSchermoLargo } from '../schermo'

export function Bilanci() {
  const { squadra } = useUtente()
  const { dati, errore, carica } = useDati(leggiBilanci)
  return (
    <Pagina titolo="Bilanci">
      {squadra && (
        <Link className="pulsante largo simula" to="/bilanci/simulatore">
          Apri il simulatore
        </Link>
      )}
      {dati ? <Lega dati={dati} /> : <StatoLettura errore={errore} carica={carica} />}
    </Pagina>
  )
}

const somma = (n: number[]) => n.reduce((a, b) => a + b, 0)

function Lega({ dati }: { dati: DatiBilanci }) {
  const mia = useUtente().squadra?.id
  const largo = useSchermoLargo()
  // La propria squadra è sempre la prima.
  const squadre = dati.squadre.toSorted((a, b) => Number(b.id === mia) - Number(a.id === mia))
  const letti = squadre[0]?.leghe
  const sotto = squadre.filter((s) => s.leghe && s.leghe.crediti < 0)
  const provvisorio = !dati.fpf.confermato
  const colonne: Colonna<Bilancio>[] = [
    {
      nome: 'Squadra',
      valore: (s) => s.nome,
      mostra: (s) => (
        <Link className="con-stemma" to={`/bilanci/${s.id}`}>
          <Stemma id={s.id} nome={s.nome} lato={30} />
          {s.nome}
        </Link>
      ),
    },
    { nome: 'Valore rosa', valore: (s) => s.rosa, mostra: (s) => numero(s.rosa) },
    {
      nome: 'Crediti su Leghe',
      valore: (s) => s.leghe?.crediti ?? null,
      mostra: (s) => (s.leghe ? numero(s.leghe.crediti) : '–'),
    },
    {
      nome: 'NBA',
      valore: (s) => s.nba?.importo ?? null,
      mostra: (s) => (s.nba ? conSegno(s.nba.importo) : 'da confermare'),
    },
    {
      nome: provvisorio ? 'FPF provvisorio' : 'FPF',
      valore: (s) => s.fpf?.totale ?? null,
      mostra: (s) => (s.fpf ? conSegno(s.fpf.totale) : '–'),
    },
    {
      nome: `Fattore casa ${dati.stagioneFattore}`,
      valore: (s) => s.fattore,
      mostra: (s) => conSegno(s.fattore),
    },
  ]
  return (
    <>
      <p className="sottotitolo">Stagione {dati.stagione}</p>
      <Numeri
        voci={[
          ['Rose', numero(somma(squadre.map((s) => s.rosa)))],
          ['Crediti su Leghe', letti ? numero(somma(squadre.map((s) => s.leghe!.crediti))) : '–'],
          ['Obiettivo NBA', numero(dati.obiettivo)],
        ]}
      />
      <p className="nota-pagina">
        Le rose valgono i prezzi pagati.{' '}
        {letti
          ? `I crediti sono quelli letti su Leghe il ${dataEstesa(letti.letti_il)}.`
          : 'I crediti si leggono su Leghe dopo il mercato di gennaio e a giugno.'}{' '}
        L’NBA si calcola a giugno, con contratti e U21 al nuovo FVM, tranne chi è in scadenza.
      </p>
      {sotto.length > 0 && (
        <Avviso titolo="Crediti sotto zero">
          {sotto.map((s) => `${s.nome} (${conSegno(s.leghe!.crediti)})`).join(', ')}
        </Avviso>
      )}
      {largo ? (
        <Tabella titolo="Bilanci" colonne={colonne} righe={squadre} chiave={(s) => s.id} />
      ) : (
        <ul className="righe">
          {squadre.map((s) => (
            <li key={s.id}>
              <Link className="riga" to={`/bilanci/${s.id}`}>
                <Stemma id={s.id} nome={s.nome} lato={40} />
                <span className="riga-testo">
                  <strong>{s.nome}</strong>
                  <small>
                    Rosa {numero(s.rosa)}
                    {s.leghe && `, crediti ${numero(s.leghe.crediti)}`}
                  </small>
                  <small>
                    NBA {s.nba ? conSegno(s.nba.importo) : 'da confermare'}
                    {s.fpf && `, FPF ${conSegno(s.fpf.totale)}${provvisorio ? ' provvisorio' : ''}`}
                  </small>
                </span>
                <span className="riga-numero">
                  <strong>{conSegno(s.fattore)}</strong>
                  <small>fattore casa</small>
                </span>
                <Icona nome="avanti" lato={18} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
