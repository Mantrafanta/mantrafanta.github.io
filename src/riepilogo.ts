import { leggiCalendario } from './calendario'
import { dataBreve, dataEstesa } from './formato'
import { prossimeDate, type Prossima } from './home'
import { dopoGiorni, oggi } from './prestiti'
import { leggiScadenze, TIPI_SCADENZA, type Scadenza } from './scadenze'
import { leggiStagione } from './stagione'
import { leggiMercato, riassunto, type DatiMercato } from './trattative'

const GIORNI = 14
type Dati = {
  fase: string
  date: Prossima[]
  scadenze: Scadenza[]
  trattative: DatiMercato['trattative']
  squadre: DatiMercato['squadre']
}

/** Solo ciò che nell'app vedono già tutti: il testo finisce nel gruppo. */
export async function leggiRiepilogo() {
  const [stagione, calendario, scadenze, mercato] = await Promise.all([
    leggiStagione(),
    leggiCalendario(),
    leggiScadenze(),
    leggiMercato(),
  ])
  return scriviRiepilogo({
    fase: stagione.fasi.find((f) => f.fase === stagione.attuale)!.nome,
    date: prossimeDate(calendario, mercato.sessioni),
    scadenze: scadenze.scadenze,
    trattative: mercato.trattative,
    squadre: mercato.squadre,
  })
}

/** Gli asterischi sono il grassetto di WhatsApp. */
export function scriviRiepilogo(dati: Dati, giorno = oggi()) {
  const { trattative, squadre } = dati
  const accordo = (t: Dati['trattative'][number]) =>
    `${squadre.get(t.proponente)} e ${squadre.get(t.altra)}: ${riassunto(t)}`
  const da = dopoGiorni(giorno, -GIORNI)
  const parti: [string, string[]][] = [
    ['Prossime date', dati.date.slice(0, 4).map((d) => `${dataBreve(d.data)}: ${d.testo}`)],
    ['Trattative da approvare', trattative.filter((t) => t.stato === 'proposta').map(accordo)],
    [
      `Trattative approvate, ultimi ${GIORNI} giorni`,
      trattative
        .filter((t) => t.stato === 'approvata' && t.effetto_il && t.effetto_il >= da)
        .map(accordo),
    ],
    [
      `Scadenze, prossimi ${GIORNI} giorni`,
      dati.scadenze
        .filter((s) => s.data <= dopoGiorni(giorno, GIORNI))
        .map((s) => `${dataBreve(s.data)}: ${TIPI_SCADENZA[s.tipo].toLowerCase()}, ${s.titolo}`),
    ],
  ]
  return [
    `*Mantrafanta, ${dataEstesa(giorno)}*\nAdesso: ${dati.fase}`,
    ...parti
      .filter(([, voci]) => voci.length > 0)
      .map(([titolo, voci]) => [`*${titolo}*`, ...voci.map((v) => `- ${v}`)].join('\n')),
    'https://mantrafanta.github.io',
  ].join('\n\n')
}
