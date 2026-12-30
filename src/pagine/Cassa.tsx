import { useState, type FormEvent } from 'react'
import { useUtente } from '../accesso/sessione'
import {
  contoSquadra,
  correggi,
  inCassa,
  leggiCassa,
  nomeConto,
  registra,
  salvaPaganti,
  TIPI,
  type DatiCassa,
  type Pagamento,
  type Tipo,
} from '../cassa'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { ConMotivo } from '../componenti/ConMotivo'
import { MostraEsito, StatoLettura } from '../componenti/Esito'
import { Numeri } from '../componenti/Numeri'
import { Pagina } from '../componenti/Pagina'
import { Spunta } from '../componenti/Spunta'
import { Stemma } from '../componenti/Stemma'
import { useAzione, useDati } from '../dati'
import { dataBreve, euro, euroConSegno } from '../formato'
import { oggi } from '../prestiti'

type Contenuto = { dati: DatiCassa; carica: () => Promise<unknown> }

export function Cassa() {
  const { dati, errore, carica } = useDati(leggiCassa)
  return (
    <Pagina titolo="Cassa in euro">
      {dati ? (
        <Contenuto dati={dati} carica={carica} />
      ) : (
        <StatoLettura errore={errore} carica={carica} />
      )}
    </Pagina>
  )
}

function Contenuto({ dati, carica }: Contenuto) {
  const { admin, squadra } = useUtente()
  // La propria squadra è sempre la prima.
  const squadre = dati.squadre
    .toSorted((a, b) => Number(b.id === squadra?.id) - Number(a.id === squadra?.id))
    .map((s) => ({ ...s, conto: contoSquadra(dati, s.id) }))
  const saldi = squadre.map((s) => s.conto.saldo)
  const somma = (n: number[]) => n.reduce((a, b) => a + b, 0)
  const asteIndicate = dati.conti.some(
    (c) => c.voce === 'aste' && c.stagione === dati.stagione.anno,
  )
  const finita = dati.conti.some((c) => c.voce === 'sconfitte' && c.stagione === dati.stagione.anno)
  const elenco = (
    <section>
      <h2>Le squadre</h2>
      <ul className="righe">
        {squadre.map((s) => (
          <li key={s.id}>
            <Squadra
              id={s.id}
              nome={s.nome}
              conto={s.conto}
              aperta={s.id === squadra?.id}
              carica={admin ? carica : undefined}
            />
          </li>
        ))}
      </ul>
    </section>
  )
  return (
    <>
      <p className="sottotitolo">Stagione {dati.stagione.nome}</p>
      <Numeri
        voci={[
          ['In cassa', euro(inCassa(dati))],
          ['Da incassare', euro(-somma(saldi.filter((s) => s < 0)))],
          ['Da restituire', euro(somma(saldi.filter((s) => s > 0)))],
        ]}
      />
      <p className="nota-pagina">
        L’app non fa pagamenti: l’admin scrive quelli già avvenuti.
        {!finita && ' Pareggi, sconfitte e premi si aggiungono a giugno, con la classifica finale.'}
      </p>
      {!asteIndicate && (
        <Avviso titolo="Non si sa ancora chi paga le aste">
          Le pagano le squadre arrivate nella seconda metà della classifica scorsa, che nell’app non
          c’è. {admin ? 'Indicale in «Chi paga le aste».' : 'Le indica l’admin.'}
        </Avviso>
      )}
      {admin ? (
        <div className="colonne">
          {elenco}
          <div>
            <Registra dati={dati} carica={carica} />
            {!dati.asteDaClassifica && <Paganti dati={dati} carica={carica} />}
          </div>
        </div>
      ) : (
        elenco
      )}
    </>
  )
}

function Squadra(p: {
  id: number
  nome: string
  conto: ReturnType<typeof contoSquadra>
  aperta: boolean
  /** Solo per l'admin, che può correggere. */
  carica?: () => Promise<unknown>
}) {
  const { conti, pagamenti, riporto, dovuto, versato, saldo } = p.conto
  const corretti = new Set(pagamenti.map((x) => x.corregge))
  return (
    <details open={p.aperta}>
      <summary className="riga">
        <Stemma id={p.id} nome={p.nome} lato={40} />
        <span className="riga-testo">
          <strong>{p.nome}</strong>
          <small>
            Dovuto {euro(dovuto)}, versato {euro(versato)}
          </small>
        </span>
        <span className="riga-numero">
          <strong>{euroConSegno(saldo)}</strong>
          <small>{saldo < 0 ? 'da pagare' : saldo > 0 ? 'in credito' : 'in pari'}</small>
        </span>
      </summary>
      <ul className="movimenti">
        {riporto !== 0 && <Voce nome="Dalle stagioni prima" importo={riporto} />}
        {conti.map((c) => (
          <Voce key={c.voce} nome={nomeConto(c)} importo={c.importo} />
        ))}
        {pagamenti.map((x) => (
          <li key={x.id}>
            <Voce
              elemento="div"
              nome={x.corregge === null ? TIPI[x.tipo] : (x.nota ?? '')}
              nota={[
                x.corregge === null && x.nota,
                dataBreve(x.data),
                x.autore,
                corretti.has(x.id) && 'corretto',
              ]
                .filter(Boolean)
                .join(', ')}
              importo={x.importo}
            />
            {p.carica && x.corregge === null && !corretti.has(x.id) && (
              <Correzione pagamento={x} carica={p.carica} />
            )}
          </li>
        ))}
      </ul>
    </details>
  )
}

function Voce(p: { nome: string; nota?: string; importo: number; elemento?: 'div' }) {
  const Elemento = p.elemento ?? 'li'
  return (
    <Elemento className="riga">
      <span className="riga-testo">
        {p.nome}
        {p.nota && <small>{p.nota}</small>}
      </span>
      <span className="riga-numero">{euroConSegno(p.importo)}</span>
    </Elemento>
  )
}

function Correzione({
  pagamento,
  carica,
}: {
  pagamento: Pagamento
  carica: () => Promise<unknown>
}) {
  return (
    <ConMotivo
      apri="Correggi"
      conferma="Annulla il pagamento"
      domanda="Perché è sbagliato?"
      nota={`Aggiunge un pagamento contrario, ${euroConSegno(-pagamento.importo)}. Poi inserisci quello giusto.`}
      azione={(motivo) => correggi(pagamento.id, motivo)}
      carica={carica}
    />
  )
}

/** Le squadre da spuntare. */
function Squadre(p: {
  titolo: string
  dati: DatiCassa
  scelte: number[]
  cambia: (scelte: number[]) => void
  nota?: (squadra: number) => string
}) {
  return (
    <fieldset className="scheda">
      <legend>{p.titolo}</legend>
      {p.dati.squadre.map((s) => (
        <Spunta
          key={s.id}
          titolo={s.nome}
          nota={p.nota?.(s.id)}
          scelta={p.scelte.includes(s.id)}
          cambia={(si) => p.cambia(si ? [...p.scelte, s.id] : p.scelte.filter((x) => x !== s.id))}
        />
      ))}
    </fieldset>
  )
}

function Registra({ dati, carica }: Contenuto) {
  const [tipo, setTipo] = useState<Tipo>('versamento')
  const [squadre, setSquadre] = useState<number[]>([])
  const [importo, setImporto] = useState(String(dati.quota / 100))
  const [data, setData] = useState(oggi)
  const [nota, setNota] = useState('')
  const { attesa, esito, esegui } = useAzione(carica)
  return (
    <section>
      <h2>Registra un pagamento</h2>
      <form
        className="scheda"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void esegui(async () => {
            await registra({
              tipo,
              squadre,
              importo: Math.round(Number(importo) * 100),
              data,
              nota,
            })
            return { fatto: 'Registrato' }
          }).then((fatto) => {
            if (fatto) {
              setSquadre([])
              setNota('')
            }
          })
        }}
      >
        <Campo etichetta="Che cosa">
          {(comuni) => (
            <select {...comuni} value={tipo} onChange={(e) => setTipo(e.target.value as Tipo)}>
              <option value="versamento">Una squadra ha versato</option>
              <option value="rimborso">Rimborso a una squadra</option>
              <option value="premio">Premio pagato</option>
            </select>
          )}
        </Campo>
        <div className="affiancati">
          <Campo
            etichetta="Euro a squadra"
            type="number"
            inputMode="decimal"
            min={0.01}
            max={10000}
            step={0.01}
            required
            value={importo}
            onChange={(e) => setImporto(e.target.value)}
          />
          <Campo
            etichetta="Data"
            type="date"
            required
            max={oggi()}
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
        </div>
        <Squadre
          titolo="Quali squadre"
          dati={dati}
          scelte={squadre}
          cambia={setSquadre}
          nota={(s) => `Saldo ${euroConSegno(contoSquadra(dati, s).saldo)}`}
        />
        <Campo etichetta="Nota, se serve" value={nota} onChange={(e) => setNota(e.target.value)} />
        <MostraEsito esito={esito} />
        <button className="pulsante" disabled={attesa || squadre.length === 0}>
          Registra
        </button>
      </form>
    </section>
  )
}

function Paganti({ dati, carica }: Contenuto) {
  const salvate = dati.conti
    .filter((c) => c.voce === 'aste' && c.stagione === dati.stagione.anno)
    .map((c) => c.squadra)
  const [scelte, setScelte] = useState(salvate)
  const { attesa, esito, esegui } = useAzione(carica)
  const quante = Math.floor(dati.squadre.length / 2)
  return (
    <section>
      <h2>Chi paga le aste</h2>
      <form
        className="scheda"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void esegui(async () => {
            await salvaPaganti(scelte)
            return { fatto: 'Salvato' }
          })
        }}
      >
        <p className="nota-pagina">
          Serve solo quest’anno. Dalla prossima stagione lo decide la classifica finale.
        </p>
        <Squadre
          titolo={`Le ultime ${quante} della classifica scorsa`}
          dati={dati}
          scelte={scelte}
          cambia={setScelte}
        />
        <MostraEsito esito={esito} />
        <button className="pulsante" disabled={attesa || scelte.length !== quante}>
          Salva
        </button>
      </form>
    </section>
  )
}
