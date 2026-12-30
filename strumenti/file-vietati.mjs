// La repository è pubblica: ferma i file che possono contenere dati della Lega.
import { execFileSync } from 'node:child_process'

const VIETATI =
  /(\.(xlsx?|xlsm|csv|docx?|pdf|dump|sqlite|db|zip)|(^|\/)\.env(\.(?!example$)[^/]*)?)$/i

const file = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0')
const trovati = file.filter((f) => VIETATI.test(f))

if (trovati.length > 0) {
  console.error('Questi file non possono stare in una repository pubblica:')
  for (const f of trovati) console.error(`- ${f}`)
  process.exit(1)
}
console.log('Nessun file vietato.')
