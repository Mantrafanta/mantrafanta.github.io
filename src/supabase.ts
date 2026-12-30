import { createClient } from '@supabase/supabase-js'

// Sono valori pubblici: ciò che si può leggere lo decidono le regole di accesso nel database.
// In locale si possono sostituire da .env.local (vedi .env.example).
const indirizzo = import.meta.env.VITE_SUPABASE_URL ?? 'https://ulpmpurwdyrenvgdyeva.supabase.co'
const chiave =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_86Sq6ouYJHRmU-svNwLj3A_iuj_wDMS'

export const supabase = createClient(indirizzo, chiave, {
  // Nessun accesso arriva dall'indirizzo della pagina: gli inviti hanno la loro schermata.
  auth: { detectSessionInUrl: false },
})
