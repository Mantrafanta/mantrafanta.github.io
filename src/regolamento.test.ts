import { expect, test, vi } from 'vitest'
import { cercaNelTesto, dividi, numeroDi } from './regolamento'

vi.mock('./supabase', () => ({ supabase: {} }))

const TESTO = `# 7. Rosa
Si gioca con una rosa completa.
| Reparto | Minimo |
| Portieri | 3 |

# 12. Contratti
## 12.1 Slot
- Otto ordinari
- Tre extra`

test('il testo si divide in capitoli, punti, elenchi e tabelle', () => {
  const [rosa, contratti] = dividi(TESTO)
  expect(rosa).toEqual({
    titolo: '7. Rosa',
    numero: '7',
    blocchi: [
      { tipo: 'testo', testo: 'Si gioca con una rosa completa.' },
      {
        tipo: 'tabella',
        righe: [
          ['Reparto', 'Minimo'],
          ['Portieri', '3'],
        ],
      },
    ],
  })
  expect(contratti!.blocchi).toEqual([
    { tipo: 'punto', testo: '12.1 Slot' },
    { tipo: 'elenco', voci: ['Otto ordinari', 'Tre extra'] },
  ])
  expect(dividi('Solo testo')[0]!.titolo).toBe('Premessa')
  expect(numeroDi('Premessa')).toBe('')
})

test('la ricerca trova le parole in qualsiasi ordine e dice in quale punto', () => {
  const capitoli = dividi(TESTO)
  expect(cercaNelTesto(capitoli, 'ordinari OTTO').map((t) => t.punto)).toEqual(['12.1 Slot'])
  expect(cercaNelTesto(capitoli, 'contratti extra').map((t) => t.testo)).toEqual(['Tre extra'])
  expect(cercaNelTesto(capitoli, 'portieri')[0]!.testo).toBe('Portieri, 3')
  expect(cercaNelTesto(capitoli, 'allenatore')).toEqual([])
})
