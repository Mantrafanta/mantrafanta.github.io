import { Link } from 'react-router'
import { useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { StatoLettura } from '../componenti/Esito'
import { Icona } from '../componenti/Icona'
import { Pagina } from '../componenti/Pagina'
import { Tabella, type Colonna } from '../componenti/Tabella'
import { useDati } from '../dati'
import { conSegno, numero } from '../formato'
import { leggiRose, type Squadra } from '../rose'
import { useSchermoLargo } from '../schermo'

const COLONNE: Colonna<Squadra>[] = [
  {
    nome: 'Squadra',
    valore: (s) => s.nome,
    mostra: (s) => <Link to={`/rose/${s.id}`}>{s.nome}</Link>,
  },
  { nome: 'Presidente', valore: (s) => s.presidente },
  { nome: 'Giocatori', valore: (s) => s.rosa.length },
  { nome: 'Portieri', valore: (s) => s.portieri },
  { nome: 'Valore rosa', valore: (s) => s.valore, mostra: (s) => numero(s.valore) },
  { nome: 'Saldo crediti', valore: (s) => s.saldo, mostra: (s) => conSegno(s.saldo) },
  {
    nome: 'Limiti',
    valore: (s) => s.fuoriLimite.join('. ') || 'a posto',
    mostra: (s) =>
      s.fuoriLimite.length > 0 ? (
        <span className="etichetta tono-errore">{s.fuoriLimite.join('. ')}</span>
      ) : (
        'a posto'
      ),
  },
]

export function Rose() {
  const { dati, errore, carica } = useDati(leggiRose)
  const mia = useUtente().squadra?.id
  const largo = useSchermoLargo()
  if (!dati) {
    return (
      <Pagina titolo="Rose">
        <StatoLettura errore={errore} carica={carica} />
      </Pagina>
    )
  }
  // La propria squadra è sempre la prima.
  const squadre = dati.squadre.toSorted((a, b) => Number(b.id === mia) - Number(a.id === mia))
  const fuori = squadre.filter((s) => s.fuoriLimite.length > 0)
  return (
    <Pagina titolo="Rose">
      <p className="sottotitolo">{squadre.length} squadre</p>
      {fuori.map((s) => (
        <Avviso key={s.id} titolo={`${s.nome} è fuori limite`}>
          {s.fuoriLimite.join('. ')}
        </Avviso>
      ))}
      {largo ? (
        <Tabella titolo="Squadre" colonne={COLONNE} righe={squadre} chiave={(s) => s.id} />
      ) : (
        <ul className="righe">
          {squadre.map((s) => (
            <li key={s.id}>
              <Link className="riga" to={`/rose/${s.id}`}>
                <span className="riga-testo">
                  <strong>{s.nome}</strong>
                  <small>
                    {[s.id === mia ? 'Tu' : s.presidente, `${s.rosa.length} giocatori`]
                      .filter(Boolean)
                      .join(', ')}
                  </small>
                </span>
                <span className="riga-numero">
                  <strong>{numero(s.valore)}</strong>
                  <small>valore rosa</small>
                </span>
                <Icona nome="avanti" lato={18} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Pagina>
  )
}
