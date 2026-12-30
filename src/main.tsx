import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import { App } from './App'
import { Aggiornamento } from './componenti/Aggiornamento'
import './installazione'
import './stile.css'

// HashRouter: GitHub Pages serve solo file, con il cancelletto ogni pagina si può ricaricare.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
    <Aggiornamento />
  </StrictMode>,
)
