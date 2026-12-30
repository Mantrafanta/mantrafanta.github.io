import { Link, Route, Routes } from 'react-router'
import { InArrivo, Pagina } from './componenti/Pagina'
import { Struttura } from './componenti/Struttura'
import { Altro } from './pagine/Altro'
import { Home } from './pagine/Home'
import { Importazione } from './pagine/Importazione'
import { Parametri } from './pagine/Parametri'
import { PrimoAccesso } from './pagine/PrimoAccesso'
import { RosaSquadra } from './pagine/RosaSquadra'
import { Rose } from './pagine/Rose'
import { SchedaGiocatore } from './pagine/SchedaGiocatore'
import { SoloConAccesso } from './pagine/SoloConAccesso'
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
          <Route
            path="mercato"
            element={
              <Pagina titolo="Mercato">
                <InArrivo>Le trattative della Lega e le nuove proposte.</InArrivo>
              </Pagina>
            }
          />
          <Route
            path="bilanci"
            element={
              <Pagina titolo="Bilanci">
                <InArrivo>I conti delle 10 squadre e il simulatore.</InArrivo>
              </Pagina>
            }
          />
          <Route path="altro" element={<Altro />} />
          <Route path="altro/importazione" element={<Importazione />} />
          <Route path="altro/parametri" element={<Parametri />} />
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
