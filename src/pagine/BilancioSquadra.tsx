import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useUtente } from '../accesso/sessione'
import {
  CAUSALI,
  leggiBilanci,
  leggiMovimenti,
  type Bilancio,
  type DatiBilanci,
  type MovimentoSquadra,
} from '../bilanci'
import { StatoLettura } from '../componenti/Esito'
import { Filtro } from '../componenti/Filtro'
import { Icona } from '../componenti/Icona'
import { Numeri } from '../componenti/Numeri'
import { Pagina } from '../componenti/Pagina'
import { Stemma } from '../componenti/Stemma'
import { useDati } from '../dati'
import { conSegno, dataBreve, dataEstesa, numero } from '../formato'
import { nomeStagione, VOCI_FPF, vociFpf } from '../fpf'
import { oggi } from '../prestiti'

export function BilancioSquadra() {
  const id = Number(useParams().squadra)
  const { dati, errore, carica } = useDati(leggiBilanci)
  const mia = useUtente().squadra?.id
  const squadra = dati?.squadre.find((s) => s.id === id)
  return (
    <>
      <Link className="indietro" to="/bilanci">
        <Icona nome="indietro" lato={18} /> Bilanci
      </Link>
      <Pagina
        titolo={squadra?.nome ?? 'Bilancio'}
        figura={squadra && <Stemma id={id} nome={squadra.nome} lato={64} />}
        sotto={id === mia ? 'La tua squadra' : (squadra?.presidente ?? 'Senza presidente nell’app')}
        evidenza={
          squadra && (
            <Numeri
              voci={[
                ['Valore rosa', numero(squadra.rosa)],
                ['Crediti su Leghe', squadra.leghe ? numero(squadra.leghe.crediti) : '–'],
                ['Fattore casa', conSegno(squadra.fattore)],
              ]}
            />
          )
        }
      >
        {!dati ? (
          <StatoLettura errore={errore} carica={carica} />
        ) : squadra ? (
          <>
            <p className="nota-pagina">
              {squadra.leghe
                ? `Crediti letti su Leghe il ${dataEstesa(squadra.leghe.letti_il)}. `
                : 'I crediti si leggono su Leghe dopo il mercato di gennaio e a giugno. '}
              Il fattore casa è quello del {dati.stagioneFattore}.
            </p>
            <Conti key={id} squadra={squadra} dati={dati} />
          </>
        ) : (
          <div className="scheda">Questa squadra non esiste.</div>
        )}
      </Pagina>
    </>
  )
}

function Conti({ squadra, dati }: { squadra: Bilancio; dati: DatiBilanci }) {
  const { id } = squadra
  const { stagione } = dati.fpf
  const leggi = useCallback(() => leggiMovimenti(id, stagione), [id, stagione])
  const { dati: movimenti, errore, carica } = useDati(leggi)
  if (!movimenti) return <StatoLettura errore={errore} carica={carica} />
  return (
    <div className="colonne">
      <div>
        <Fpf squadra={squadra} dati={dati} movimenti={movimenti} />
        <Nba squadra={squadra} />
      </div>
      <Movimenti movimenti={movimenti} />
    </div>
  )
}

function Fpf(p: { squadra: Bilancio; dati: DatiBilanci; movimenti: MovimentoSquadra[] }) {
  const { fpf } = p.squadra
  const { dal, al, confermato, stagione, movimenti: voceDi } = p.dati.fpf
  if (!fpf) {
    return (
      <section>
        <h2>FPF</h2>
        <div className="scheda">
          Si calcola dai crediti letti su Leghe dopo il mercato di gennaio, e decide il fattore casa
          della stagione seguente.
        </div>
      </section>
    )
  }
  return (
    <section>
      <h2>FPF {confermato ? 'confermato' : 'provvisorio'}</h2>
      {!confermato && (
        <p className="nota-pagina">Conta ciò che è già registrato fino al {dataEstesa(al)}.</p>
      )}
      <ul className="righe">
        {vociFpf
          .filter((v) => fpf.voci[v] !== undefined)
          .map((v) => (
            <li key={v}>
              {v === 'residuo' ? (
                <div className="riga">
                  <span className="riga-testo">
                    <strong>{VOCI_FPF[v]}</strong>
                    <small>Letto su Leghe il {dataEstesa(dal)}</small>
                  </span>
                  <span className="riga-numero">{conSegno(fpf.voci[v]!)}</span>
                </div>
              ) : (
                <details>
                  <summary className="riga">
                    <span className="riga-testo">
                      <strong>{VOCI_FPF[v]}</strong>
                    </span>
                    <span className="riga-numero">{conSegno(fpf.voci[v]!)}</span>
                  </summary>
                  <Elenco movimenti={p.movimenti.filter((m) => voceDi[m.id] === v)} />
                </details>
              )}
            </li>
          ))}
        <li className="riga">
          <span className="riga-testo">
            <strong>Totale</strong>
            <small>
              Fattore casa {nomeStagione(stagione + 1)}:{' '}
              {fpf.prima === fpf.dopo ? 'resta' : `da ${conSegno(fpf.prima)} a`}{' '}
              {conSegno(fpf.dopo)}
            </small>
          </span>
          <span className="riga-numero">
            <strong>{conSegno(fpf.totale)}</strong>
          </span>
        </li>
      </ul>
    </section>
  )
}

function Nba({ squadra: { nba } }: { squadra: Bilancio }) {
  return (
    <section>
      <h2>NBA</h2>
      {nba ? (
        <ul className="righe">
          {(
            [
              ['Partenza', `${nba.posizione}ª in classifica`, nba.base],
              ['Quota', 'Uguale per tutti, porta la Lega all’obiettivo', nba.quota],
              [
                'NBA',
                `A giugno valeva ${numero(nba.valore_rosa)} di rosa e ${numero(nba.crediti)} di crediti`,
                nba.importo,
              ],
            ] as const
          ).map(([nome, nota, importo]) => (
            <li key={nome} className="riga">
              <span className="riga-testo">
                <strong>{nome}</strong>
                <small>{nota}</small>
              </span>
              <span className="riga-numero">{conSegno(importo)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="scheda">Da confermare: lo calcola il Triumvirato a giugno.</div>
      )}
    </section>
  )
}

function Movimenti({ movimenti }: { movimenti: MovimentoSquadra[] }) {
  const [causale, setCausale] = useState('')
  const presenti = Object.keys(CAUSALI).filter((c) => movimenti.some((m) => m.causale === c))
  return (
    <section>
      <h2>Movimenti in crediti</h2>
      <p className="nota-pagina">
        Gli acquisti all’asta non sono qui: si vedono come prezzi nella rosa.
      </p>
      {movimenti.length === 0 ? (
        <div className="scheda">Ancora nessun movimento.</div>
      ) : (
        <>
          <div className="filtri">
            <Filtro
              nome="Causale"
              valore={causale}
              cambia={setCausale}
              voci={presenti}
              mostra={(c) => CAUSALI[c]!}
            />
          </div>
          <div className="righe">
            <Elenco movimenti={movimenti.filter((m) => !causale || m.causale === causale)} />
          </div>
        </>
      )}
    </section>
  )
}

function Elenco({ movimenti }: { movimenti: MovimentoSquadra[] }) {
  return (
    <ul className="movimenti">
      {movimenti.map((m) => (
        <li key={m.id} className="riga">
          <span className="riga-testo">
            {m.descrizione}
            <small>
              {[CAUSALI[m.causale], dataBreve(m.data), m.autore ?? 'dati iniziali']
                .filter(Boolean)
                .join(', ')}
            </small>
          </span>
          <span className="riga-numero">
            {conSegno(m.importo)}
            {m.data > oggi() && <small>in arrivo</small>}
          </span>
        </li>
      ))}
    </ul>
  )
}
