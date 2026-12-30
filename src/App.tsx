import { Link, Route, Routes } from 'react-router'
import { Pagina } from './componenti/Pagina'
import { Struttura } from './componenti/Struttura'
import { Altro } from './pagine/Altro'
import { Approvazioni } from './pagine/Approvazioni'
import { Avvisi } from './pagine/Avvisi'
import { Bilanci } from './pagine/Bilanci'
import { BilancioSquadra } from './pagine/BilancioSquadra'
import { Bonus } from './pagine/Bonus'
import { Bozza } from './pagine/Bozza'
import { Cassa } from './pagine/Cassa'
import { Clausole } from './pagine/Clausole'
import { Contratti } from './pagine/Contratti'
import { DatiLeghe } from './pagine/DatiLeghe'
import { DettaglioTrattativa } from './pagine/DettaglioTrattativa'
import { DichiarazioneEstiva } from './pagine/DichiarazioneEstiva'
import { Fpf } from './pagine/Fpf'
import { Gestione } from './pagine/Gestione'
import { Home } from './pagine/Home'
import { Importazione } from './pagine/Importazione'
import { Mercato } from './pagine/Mercato'
import { SessioneMercato } from './pagine/SessioneMercato'
import { Nba } from './pagine/Nba'
import { NuovaTrattativa } from './pagine/NuovaTrattativa'
import { Parametri } from './pagine/Parametri'
import { PrimoAccesso } from './pagine/PrimoAccesso'
import { Registro } from './pagine/Registro'
import { Regolamento } from './pagine/Regolamento'
import { RosaSquadra } from './pagine/RosaSquadra'
import { Richiesta } from './pagine/Richiesta'
import { Rose } from './pagine/Rose'
import { Scadenzario } from './pagine/Scadenzario'
import { SchedaGiocatore } from './pagine/SchedaGiocatore'
import { Stagione } from './pagine/Stagione'
import { Sessioni } from './pagine/Sessioni'
import { Simulatore } from './pagine/Simulatore'
import { SoloConAccesso } from './pagine/SoloConAccesso'
import { StemmaSquadra } from './pagine/StemmaSquadra'
import { Utenti } from './pagine/Utenti'

export function App() {
  return (
    <Routes>
      <Route path="invito/:codice" element={<PrimoAccesso />} />
      <Route element={<SoloConAccesso />}>
        <Route element={<Struttura />}>
          <Route index element={<Home />} />
          <Route path="rose" element={<Rose />} />
          <Route path="rose/:squadra" element={<RosaSquadra />} />
          <Route path="rose/giocatore/:giocatore" element={<SchedaGiocatore />} />
          <Route path="mercato" element={<Mercato />} />
          <Route path="mercato/sessione/:sessione" element={<SessioneMercato />} />
          <Route path="mercato/:trattativa" element={<DettaglioTrattativa />} />
          <Route path="mercato/nuova" element={<NuovaTrattativa />} />
          <Route path="mercato/bozza/:bozza" element={<Bozza />} />
          <Route path="bilanci" element={<Bilanci />} />
          <Route path="bilanci/simulatore" element={<Simulatore />} />
          <Route path="bilanci/:squadra" element={<BilancioSquadra />} />
          <Route path="avvisi" element={<Avvisi />} />
          <Route path="altro" element={<Altro />} />
          <Route path="altro/approvazioni" element={<Approvazioni />} />
          <Route path="altro/bonus" element={<Bonus />} />
          <Route path="altro/cassa" element={<Cassa />} />
          <Route path="altro/clausole" element={<Clausole />} />
          <Route path="altro/contratti" element={<Contratti />} />
          <Route path="altro/dati-leghe" element={<DatiLeghe />} />
          <Route path="altro/dichiarazione" element={<DichiarazioneEstiva />} />
          <Route path="altro/fpf" element={<Fpf />} />
          <Route path="altro/gestione" element={<Gestione />} />
          <Route path="altro/importazione" element={<Importazione />} />
          <Route path="altro/nba" element={<Nba />} />
          <Route path="altro/parametri" element={<Parametri />} />
          <Route path="altro/registro" element={<Registro />} />
          <Route path="altro/regolamento" element={<Regolamento />} />
          <Route path="altro/richieste/:richiesta" element={<Richiesta />} />
          <Route path="altro/scadenzario" element={<Scadenzario />} />
          <Route path="altro/sessioni" element={<Sessioni />} />
          <Route path="altro/stagione" element={<Stagione />} />
          <Route path="altro/stemma/:squadra?" element={<StemmaSquadra />} />
          <Route path="altro/utenti" element={<Utenti />} />
          <Route
            path="*"
            element={
              <Pagina titolo="Pagina non trovata">
                <div className="scheda">
                  <p>Questo indirizzo non esiste.</p>
                  <Link to="/">Torna alla Home</Link>
                </div>
              </Pagina>
            }
          />
        </Route>
      </Route>
    </Routes>
  )
}
