import { Link, Route, Routes } from 'react-router'
import { InArrivo, Pagina } from './componenti/Pagina'
import { Struttura } from './componenti/Struttura'
import { Altro } from './pagine/Altro'

export function App() {
  return (
    <Routes>
      <Route element={<Struttura />}>
        <Route
          index
          element={
            <Pagina titolo="Home">
              <InArrivo>Budget, cose da fare e scadenze della tua squadra.</InArrivo>
            </Pagina>
          }
        />
        <Route
          path="rose"
          element={
            <Pagina titolo="Rose">
              <InArrivo>Le 10 squadre, con giocatori e contratti.</InArrivo>
            </Pagina>
          }
        />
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
    </Routes>
  )
}
