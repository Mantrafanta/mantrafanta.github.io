import { useUtente } from '../accesso/sessione'
import { InArrivo, Pagina } from '../componenti/Pagina'

export function Home() {
  const utente = useUtente()
  return (
    <Pagina titolo={utente.squadra?.nome ?? `Ciao, ${utente.nome}`} nome="Home">
      <InArrivo>Budget, cose da fare e scadenze della tua squadra.</InArrivo>
    </Pagina>
  )
}
