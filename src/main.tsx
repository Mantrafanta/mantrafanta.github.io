import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import { App } from './App'
import { FornitoreSessione } from './accesso/FornitoreSessione'
import { Aggiornamento } from './componenti/Aggiornamento'
import './installazione'
import './stile.css'
import { applicaTema } from './tema'

applicaTema()

// HashRouter: GitHub Pages serve solo file, con il cancelletto ogni pagina si può ricaricare.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <FornitoreSessione>
        <App />
      </FornitoreSessione>
    </HashRouter>
    <Aggiornamento />
  </StrictMode>,
)
