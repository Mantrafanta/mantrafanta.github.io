import { oggi, type Periodo } from '../prestiti'
import { Campo } from './Campo'

export function DatePrestito(p: { valore: Periodo; cambia: (valore: Periodo) => void }) {
  return (
    <div className="affiancati">
      <Campo
        etichetta="Dal"
        type="date"
        required
        max={oggi()}
        value={p.valore.dal}
        onChange={(e) => p.cambia({ ...p.valore, dal: e.target.value })}
      />
      <Campo
        etichetta="Fino al"
        type="date"
        required
        min={oggi()}
        value={p.valore.al}
        onChange={(e) => p.cambia({ ...p.valore, al: e.target.value })}
      />
    </div>
  )
}
