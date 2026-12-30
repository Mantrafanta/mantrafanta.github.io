/** La maglia con la M dell'icona, senza il fondo. */
export function Marchio() {
  return (
    <span className="marchio">
      <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
        <path
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeLinejoin="round"
          d="M8 3.5c1 2 7 2 8 0l5.5 3.5-2.5 4.5-2-1V21H7V10.5l-2 1L2.5 7z"
        />
        <path className="marchio-m" d="M9.6 17.5v-6l2.4 2.9 2.4-2.9v6" />
      </svg>
      Mantrafanta
    </span>
  )
}
