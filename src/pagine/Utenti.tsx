import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  annullaInvito,
  creaInvito,
  creaLinkPassword,
  indirizzoInvito,
  leggiAccessi,
  modificaUtente,
  rinnovaInvito,
  type Accessi,
  type Accesso,
  type InvitoAperto,
  type UtenteGestito,
} from '../accesso/gestione'
import { useAggiornaSessione, useUtente } from '../accesso/sessione'
import { Avviso } from '../componenti/Avviso'
import { Campo } from '../componenti/Campo'
import { Pagina } from '../componenti/Pagina'

const MEMBRI_TRIUMVIRATO = 3

type Esito = { errore?: string; fatto?: string; link?: { codice: string; giorni: number } }

export function Utenti() {
  return (
    <Pagina titolo="Utenti e ruoli">
      {useUtente().admin ? (
        <Gestione />
      ) : (
        <div className="scheda">Questa pagina è riservata all'admin.</div>
      )}
    </Pagina>
  )
}

function Gestione() {
  const [accessi, setAccessi] = useState<Accessi>()
  const [errore, setErrore] = useState<string>()
  const aggiornaSessione = useAggiornaSessione()

  const carica = useCallback(
    () =>
      leggiAccessi().then(
        (a) => {
          setAccessi(a)
          setErrore(undefined)
        },
        (e: Error) => setErrore(e.message),
      ),
    [],
  )
  useEffect(() => void carica(), [carica])

  const ricarica = async () => {
    await Promise.all([carica(), aggiornaSessione()])
  }

  const avviso = errore && (
    <div role="alert">
      <Avviso tono="errore" titolo={errore}>
        <button className="pulsante secondario" onClick={() => void carica()}>
          Riprova
        </button>
      </Avviso>
    </div>
  )
  if (!accessi) return avviso || <p className="attesa">Un momento…</p>

  const attivi = accessi.utenti.filter((u) => !u.sospeso)
  const triumvirato = attivi.filter((u) => u.triumvirato).length
  return (
    <>
      {avviso}
      <p className="sottotitolo">
        {accessi.squadre.length} squadre, {attivi.length}{' '}
        {attivi.length === 1 ? 'accesso attivo' : 'accessi attivi'}
      </p>
      {triumvirato !== MEMBRI_TRIUMVIRATO && (
        <Avviso titolo={`Nel Triumvirato: ${triumvirato} su ${MEMBRI_TRIUMVIRATO}`}>
          Contano solo gli accessi attivi, non gli inviti ancora da usare.
        </Avviso>
      )}
      <NuovoUtente accessi={accessi} ricarica={ricarica} />
      {accessi.inviti.length > 0 && (
        <section>
          <h2>Inviti non ancora usati</h2>
          <ul className="righe">
            {accessi.inviti.map((i) => (
              <RigaInvito key={i.email} invito={i} accessi={accessi} ricarica={ricarica} />
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2>Utenti</h2>
        <ul className="righe">
          {accessi.utenti.map((u) => (
            <RigaUtente key={u.id} utente={u} accessi={accessi} ricarica={ricarica} />
          ))}
        </ul>
      </section>
    </>
  )
}

type Comune = { accessi: Accessi; ricarica: () => Promise<void> }

/** Esegue un'azione alla volta e ne mostra l'esito accanto ai pulsanti. */
function useAzione(ricarica: () => Promise<void>) {
  const [attesa, setAttesa] = useState(false)
  const [esito, setEsito] = useState<Esito>({})
  async function esegui(azione: () => Promise<Esito>) {
    setAttesa(true)
    setEsito({})
    try {
      setEsito(await azione())
      await ricarica()
      return true
    } catch (e) {
      setEsito({ errore: (e as Error).message })
      return false
    } finally {
      setAttesa(false)
    }
  }
  return { attesa, esito, esegui }
}

function MostraEsito({ esito, nome }: { esito: Esito; nome: string }) {
  return (
    <div role="status">
      {esito.errore && <Avviso tono="errore" titolo={esito.errore} />}
      {esito.fatto && <Avviso tono="ok" titolo={esito.fatto} />}
      {esito.link && <LinkDaMandare {...esito.link} nome={nome} />}
    </div>
  )
}

function LinkDaMandare({ codice, giorni, nome }: { codice: string; giorni: number; nome: string }) {
  const [copiato, setCopiato] = useState(false)
  const link = indirizzoInvito(codice)
  const testo = `Ciao ${nome}, questo è il tuo link per entrare in Mantrafanta. Vale una volta sola, per ${giorni} giorni: ${link}`
  return (
    <div className="link-pronto">
      <Campo
        etichetta={`Link per ${nome}`}
        value={link}
        readOnly
        onFocus={(e) => e.currentTarget.select()}
        nota={`Vale una volta sola, per ${giorni} giorni. Mandalo solo a ${nome}: dopo non potrai rivederlo, ma potrai crearne un altro.`}
      />
      <div className="azioni">
        <button
          type="button"
          className="pulsante"
          onClick={() =>
            void navigator.clipboard.writeText(link).then(
              () => setCopiato(true),
              () => setCopiato(false),
            )
          }
        >
          {copiato ? 'Copiato' : 'Copia link'}
        </button>
        <a
          className="pulsante secondario"
          href={`https://wa.me/?text=${encodeURIComponent(testo)}`}
          target="_blank"
          rel="noreferrer"
        >
          Manda su WhatsApp
        </a>
      </div>
    </div>
  )
}

function SceltaSquadra(p: { accessi: Accessi; valore: number | null; diUtente?: string }) {
  const occupata = (id: number) =>
    p.accessi.utenti.find((u) => u.squadra === id && u.id !== p.diUtente)
  return (
    <Campo
      etichetta="Squadra"
      nota="Per passare una squadra a un'altra persona, toglila prima a chi la gestisce."
    >
      {(comuni) => (
        <select name="squadra" defaultValue={p.valore ?? ''} {...comuni}>
          <option value="">Nessuna</option>
          {p.accessi.squadre.map((s) => {
            const di = occupata(s.id)
            return (
              <option key={s.id} value={s.id} disabled={!!di}>
                {di ? `${s.nome} (${di.nome})` : s.nome}
              </option>
            )
          })}
        </select>
      )}
    </Campo>
  )
}

function Spunta(p: { nome: string; etichetta: string; nota: string; valore?: boolean }) {
  return (
    <label className="spunta">
      <input type="checkbox" name={p.nome} defaultChecked={p.valore} />
      <span>
        <strong>{p.etichetta}</strong>
        <small>{p.nota}</small>
      </span>
    </label>
  )
}

function CampiAccesso(p: { accessi: Accessi; valore?: UtenteGestito }) {
  return (
    <>
      <Campo
        etichetta="Nome"
        name="nome"
        defaultValue={p.valore?.nome}
        autoComplete="off"
        required
      />
      {!p.valore && (
        <Campo etichetta="Email" name="email" type="email" autoComplete="off" required />
      )}
      <SceltaSquadra
        accessi={p.accessi}
        valore={p.valore?.squadra ?? null}
        diUtente={p.valore?.id}
      />
      <Spunta
        nome="triumvirato"
        etichetta="Triumvirato"
        nota="Modifica e approva per tutta la Lega"
        valore={p.valore?.triumvirato}
      />
      <Spunta
        nome="admin"
        etichetta="Admin"
        nota="Gestisce accessi, file e parametri"
        valore={p.valore?.admin}
      />
    </>
  )
}

function leggiModulo(modulo: HTMLFormElement): Accesso {
  const dati = new FormData(modulo)
  return {
    nome: String(dati.get('nome')).trim(),
    email: String(dati.get('email') ?? '').trim(),
    squadra: Number(dati.get('squadra')) || null,
    triumvirato: dati.has('triumvirato'),
    admin: dati.has('admin'),
  }
}

function NuovoUtente({ accessi, ricarica }: Comune) {
  const [aperto, setAperto] = useState(false)
  const [nome, setNome] = useState('')
  const { attesa, esito, esegui } = useAzione(ricarica)

  async function invita(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const accesso = leggiModulo(e.currentTarget)
    setNome(accesso.nome)
    const riuscito = await esegui(async () => ({
      link: { codice: await creaInvito(accesso), giorni: 7 },
    }))
    if (riuscito) setAperto(false)
  }

  return (
    <div className="scheda">
      <MostraEsito esito={esito} nome={nome} />
      {aperto ? (
        <form onSubmit={(e) => void invita(e)}>
          <CampiAccesso accessi={accessi} />
          <div className="azioni">
            <button className="pulsante" disabled={attesa}>
              {attesa ? 'Un momento…' : 'Crea il link di invito'}
            </button>
            <button type="button" className="pulsante secondario" onClick={() => setAperto(false)}>
              Chiudi
            </button>
          </div>
        </form>
      ) : (
        <button className="pulsante largo" onClick={() => setAperto(true)}>
          Nuovo utente
        </button>
      )}
    </div>
  )
}

const giorno = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })

function Intestazione(p: {
  accesso: Accesso
  accessi: Accessi
  stato: string
  children?: ReactNode
}) {
  const { accesso } = p
  const squadra = p.accessi.squadre.find((s) => s.id === accesso.squadra)?.nome
  return (
    <summary className="riga">
      <span className="riga-testo">
        <strong>{accesso.nome}</strong>
        <small>{squadra ?? 'Nessuna squadra'}</small>
        <small>{p.stato}</small>
      </span>
      <span className="etichette">
        {accesso.triumvirato && <span className="etichetta tono-info">Triumvirato</span>}
        {accesso.admin && <span className="etichetta tono-ok">Admin</span>}
        {p.children}
      </span>
    </summary>
  )
}

function RigaInvito({ invito, accessi, ricarica }: Comune & { invito: InvitoAperto }) {
  const { attesa, esito, esegui } = useAzione(ricarica)
  return (
    <li>
      <details>
        <Intestazione
          accesso={invito}
          accessi={accessi}
          stato={`${invito.scaduto ? 'Scaduto il' : 'Scade il'} ${giorno.format(new Date(invito.scade_il))}`}
        >
          {invito.scaduto && <span className="etichetta tono-avviso">Scaduto</span>}
        </Intestazione>
        <div className="dettaglio">
          <p>{invito.email}</p>
          <MostraEsito esito={esito} nome={invito.nome} />
          <div className="azioni">
            <button
              className="pulsante"
              disabled={attesa}
              onClick={() =>
                void esegui(async () => ({
                  link: { codice: await rinnovaInvito(invito.id), giorni: 7 },
                }))
              }
            >
              Crea un link nuovo
            </button>
            <button
              className="pulsante secondario"
              disabled={attesa}
              onClick={() =>
                void esegui(async () => {
                  await annullaInvito(invito.id)
                  return {}
                })
              }
            >
              Annulla l'invito
            </button>
          </div>
          <p className="nota">Con un link nuovo quello di prima non vale più.</p>
        </div>
      </details>
    </li>
  )
}

function RigaUtente({ utente, accessi, ricarica }: Comune & { utente: UtenteGestito }) {
  const { attesa, esito, esegui } = useAzione(ricarica)

  function salva(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const { nome, squadra, triumvirato, admin } = leggiModulo(e.currentTarget)
    void esegui(async () => {
      await modificaUtente({
        id: utente.id,
        sospeso: utente.sospeso,
        nome,
        squadra,
        triumvirato,
        admin,
      })
      return { fatto: 'Modifiche salvate' }
    })
  }

  return (
    <li>
      <details>
        <Intestazione
          accesso={utente}
          accessi={accessi}
          stato={
            utente.ultimo_accesso
              ? `Ultimo accesso: ${giorno.format(new Date(utente.ultimo_accesso))}`
              : 'Nessun accesso'
          }
        >
          {utente.sospeso && <span className="etichetta tono-errore">Sospeso</span>}
        </Intestazione>
        <div className="dettaglio">
          <p>{utente.email}</p>
          <form onSubmit={salva}>
            <CampiAccesso accessi={accessi} valore={utente} />
            <MostraEsito esito={esito} nome={utente.nome} />
            <button className="pulsante" disabled={attesa}>
              Salva
            </button>
          </form>
          <div className="azioni">
            {!utente.sospeso && (
              <button
                className="pulsante secondario"
                disabled={attesa}
                onClick={() =>
                  void esegui(async () => ({
                    link: { codice: await creaLinkPassword(utente.id), giorni: 2 },
                  }))
                }
              >
                Link per una nuova password
              </button>
            )}
            <button
              className="pulsante secondario"
              disabled={attesa}
              onClick={() =>
                void esegui(async () => {
                  await modificaUtente({ ...utente, sospeso: !utente.sospeso })
                  return { fatto: utente.sospeso ? 'Accesso riattivato' : 'Accesso sospeso' }
                })
              }
            >
              {utente.sospeso ? "Riattiva l'accesso" : "Sospendi l'accesso"}
            </button>
          </div>
          {!utente.sospeso && (
            <p className="nota">
              Chi è sospeso non vede più niente da subito, ma conserva la squadra. Puoi riattivarlo
              quando vuoi.
            </p>
          )}
        </div>
      </details>
    </li>
  )
}
