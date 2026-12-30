import { useState, type FormEvent, type ReactNode } from 'react'
import {
  compatibile,
  conImporto,
  dettaglioCondizione,
  DIRITTI,
  eDiritto,
  spettaACede,
  TIPI,
  titoloCondizione,
  type Condizione,
  type TipoCondizione,
} from '../condizioni'
import { dopoMesi, periodoStandard } from '../prestiti'
import type { Trattativa } from '../trattative'
import { Campo } from './Campo'

type Giocatori = { giocatore: number; nome: string }[]
type Scambiati = Trattativa['giocatori']
type Squadre = { id: number; nome: string }[]

/** Senza "togli" è solo da leggere. */
export function ElencoCondizioni(p: {
  condizioni: Condizione[]
  giocatori: Giocatori
  squadre: Squadre
  togli?: (indice: number) => void
}) {
  return (
    <ul className="righe">
      {p.condizioni.map((c, i) => {
        const dettaglio = dettaglioCondizione(
          c,
          p.giocatori,
          (id) => p.squadre.find((s) => s.id === id)?.nome,
        )
        return (
          <li key={i} className="riga">
            <span className="riga-testo">
              <strong>{titoloCondizione(c)}</strong>
              {dettaglio && <small>{dettaglio}</small>}
            </span>
            {p.togli && (
              <button
                className="collegamento"
                aria-label={`Togli ${titoloCondizione(c)}`}
                onClick={() => p.togli!(i)}
              >
                Togli
              </button>
            )}
          </li>
        )
      })}
      {p.condizioni.length === 0 && <li className="riga">Nessuna: l’accordo finisce qui.</li>}
    </ul>
  )
}

/** Il passo delle condizioni. Una condizione entra nella bozza solo quando è completa. */
export function ScriviCondizioni(p: {
  condizioni: Condizione[]
  giocatori: Scambiati
  squadre: Squadre
  /** Il giorno di effetto: una condizione non scade prima. */
  dal: string
  cambia: (condizioni: Condizione[]) => void
  /** I pulsanti del passo: spariscono mentre si scrive, così non si lascia una condizione a metà. */
  children: ReactNode
}) {
  const [nuova, setNuova] = useState(false)
  return (
    <section>
      <h2>Condizioni e pagamenti futuri</h2>
      <ElencoCondizioni {...p} togli={(i) => p.cambia(p.condizioni.filter((_, x) => x !== i))} />
      {nuova ? (
        <Modulo
          {...p}
          aggiungi={(c) => {
            p.cambia([...p.condizioni, c])
            setNuova(false)
          }}
          annulla={() => setNuova(false)}
        />
      ) : (
        <>
          <div className="azioni conferma">
            <button className="pulsante secondario" onClick={() => setNuova(true)}>
              Aggiungi una condizione
            </button>
          </div>
          {p.children}
        </>
      )}
    </section>
  )
}

function Modulo(p: {
  giocatori: Scambiati
  squadre: Squadre
  dal: string
  aggiungi: (c: Condizione) => void
  annulla: () => void
}) {
  const [tipo, setTipo] = useState<TipoCondizione>('certa')
  const [giocatore, setGiocatore] = useState(
    p.giocatori.length === 1 ? String(p.giocatori[0]!.giocatore) : '',
  )
  const [paga, setPaga] = useState('')
  const [importo, setImporto] = useState('')
  const [massimo, setMassimo] = useState('')
  const [scadenza, setScadenza] = useState(periodoStandard(p.dal).al)
  const [testo, setTesto] = useState('')
  const [inizio, setInizio] = useState('')
  const [finoAl, setFinoAl] = useState('')
  const soldi = conImporto(tipo)
  const diritto = eDiritto(tipo)
  const adatti = p.giocatori.filter((g) => compatibile(tipo, !!g.prestito_al))
  const scelto = adatti.find((g) => String(g.giocatore) === giocatore)
  const titolare =
    diritto && scelto && p.squadre.find((s) => (s.id === scelto.da) === spettaACede(tipo))

  /** Le date di un diritto seguono il prestito; quelle di un pagamento la stagione. */
  const imposta = (t: TipoCondizione, id: string) => {
    const possibili = p.giocatori.filter((g) => compatibile(t, !!g.prestito_al))
    const g =
      possibili.find((x) => String(x.giocatore) === id) ??
      (possibili.length === 1 && eDiritto(t) ? possibili[0] : undefined)
    setTipo(t)
    setGiocatore(g ? String(g.giocatore) : '')
    if (eDiritto(t)) {
      setScadenza(g?.prestito_al ?? '')
      setFinoAl(t === 'proroga' && g?.prestito_al ? dopoMesi(g.prestito_al, 12) : '')
    } else if (eDiritto(tipo)) setScadenza(periodoStandard(p.dal).al)
  }

  const invia = (e: FormEvent) => {
    e.preventDefault()
    p.aggiungi({
      tipo,
      giocatore: giocatore ? Number(giocatore) : null,
      paga: titolare ? titolare.id : soldi ? Number(paga) : null,
      importo: soldi ? Number(importo) : null,
      massimo: tipo === 'evento' && massimo ? Number(massimo) : null,
      scadenza: scadenza || null,
      testo: tipo === 'certa' || diritto ? null : testo.trim(),
      dal: (diritto && inizio) || null,
      fino_al: tipo === 'proroga' ? finoAl : null,
    })
  }
  const crediti = { type: 'number', inputMode: 'numeric', step: 1 } as const
  return (
    <form className="scheda conferma" onSubmit={invia}>
      <Campo etichetta="Tipo" nota={TIPI[tipo].nota}>
        {(comuni) => (
          <select
            {...comuni}
            value={tipo}
            onChange={(e) => imposta(e.target.value as TipoCondizione, giocatore)}
          >
            {Object.entries(TIPI)
              .filter(([chiave]) => !eDiritto(chiave as TipoCondizione))
              .map(([chiave, t]) => (
                <option key={chiave} value={chiave}>
                  {t.nome}
                </option>
              ))}
            <optgroup label="Riscatti, recompra e proroghe">
              {DIRITTI.filter((d) => p.giocatori.some((g) => compatibile(d, !!g.prestito_al))).map(
                (d) => (
                  <option key={d} value={d}>
                    {TIPI[d].nome}
                  </option>
                ),
              )}
            </optgroup>
          </select>
        )}
      </Campo>
      {diritto && (
        <div className="affiancati">
          <Campo etichetta="Giocatore">
            {(comuni) => (
              <select
                {...comuni}
                required
                value={giocatore}
                onChange={(e) => imposta(tipo, e.target.value)}
              >
                <option value="">Scegli</option>
                {adatti.map((g) => (
                  <option key={g.giocatore} value={g.giocatore}>
                    {g.nome}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <Campo
            etichetta="Crediti"
            {...crediti}
            min={0}
            required
            value={importo}
            onChange={(e) => setImporto(e.target.value)}
          />
        </div>
      )}
      {titolare && <p className="nota">Lo esercita e lo paga {titolare.nome}.</p>}
      {soldi && !diritto && (
        <>
          <Campo
            etichetta="Chi paga"
            nota={
              tipo === 'soglia' ? 'Per un importo negativo, scegli chi restituisce.' : undefined
            }
          >
            {(comuni) => (
              <select {...comuni} required value={paga} onChange={(e) => setPaga(e.target.value)}>
                <option value="">Scegli la squadra</option>
                {p.squadre.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
            )}
          </Campo>
          <div className="affiancati">
            <Campo
              etichetta={tipo === 'evento' ? 'Crediti ogni volta' : 'Crediti'}
              {...crediti}
              min={1}
              required
              value={importo}
              onChange={(e) => setImporto(e.target.value)}
            />
            {tipo === 'evento' && (
              <Campo
                etichetta="Massimo in tutto"
                {...crediti}
                min={importo || 1}
                placeholder="Nessuno"
                value={massimo}
                onChange={(e) => setMassimo(e.target.value)}
              />
            )}
          </div>
        </>
      )}
      {tipo !== 'certa' && !diritto && (
        <Campo
          etichetta={
            tipo === 'evento' ? 'Per ogni' : tipo === 'soglia' ? 'Se' : 'Che cosa avete deciso'
          }
          placeholder={
            tipo === 'evento' ? 'presenza' : tipo === 'soglia' ? 'fa 30 presenze' : undefined
          }
          required
          pattern=".*\S.*"
          value={testo}
          onChange={(e) => setTesto(e.target.value)}
        />
      )}
      {!diritto && (
        <Campo etichetta="Giocatore">
          {(comuni) => (
            <select {...comuni} value={giocatore} onChange={(e) => setGiocatore(e.target.value)}>
              <option value="">Nessuno in particolare</option>
              {p.giocatori.map((g) => (
                <option key={g.giocatore} value={g.giocatore}>
                  {g.nome}
                </option>
              ))}
            </select>
          )}
        </Campo>
      )}
      {tipo === 'proroga' && (
        <Campo
          etichetta="Il prestito dura fino al"
          type="date"
          required
          min={scelto?.prestito_al ?? p.dal}
          value={finoAl}
          onChange={(e) => setFinoAl(e.target.value)}
        />
      )}
      {diritto && tipo !== 'obbligo' && (
        <Campo
          etichetta="Si può esercitare dal"
          nota="Lasciala vuota se si può da subito."
          type="date"
          min={p.dal}
          max={scadenza || undefined}
          value={inizio}
          onChange={(e) => setInizio(e.target.value)}
        />
      )}
      <Campo
        etichetta={tipo === 'certa' ? 'Quando si paga' : diritto ? 'Fino al' : 'Scadenza'}
        nota={
          tipo === 'certa'
            ? 'All’approvazione l’app registra i crediti con questa data.'
            : tipo === 'recompra'
              ? 'Se la lasci vuota, scade 7 giorni prima dell’asta principale.'
              : diritto
                ? tipo === 'proroga'
                  ? 'Al più tardi l’ultimo giorno di prestito.'
                  : 'Dal 30 giugno in poi l’acquisto vale dall’asta principale.'
                : soldi
                  ? 'Quel giorno il Triumvirato indica quanto è maturato.'
                  : 'Lasciala vuota se non c’è.'
        }
        type="date"
        required={soldi && tipo !== 'recompra'}
        min={p.dal}
        max={(tipo === 'proroga' && scelto?.prestito_al) || undefined}
        value={scadenza}
        onChange={(e) => setScadenza(e.target.value)}
      />
      <div className="azioni">
        <button className="pulsante">Aggiungi</button>
        <button type="button" className="pulsante secondario" onClick={p.annulla}>
          Annulla
        </button>
      </div>
    </form>
  )
}
