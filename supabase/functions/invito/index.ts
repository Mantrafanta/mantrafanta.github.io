// Attiva un accesso, o cambia la password, a chi apre un link di invito.
// È pubblica: chi la chiama non ha ancora un accesso. Decide tutto il codice del link.
// Non usa librerie: solo le API di Supabase, con la chiave segreta che resta sul server.

const ORIGINI = ['https://mantrafanta.github.io', 'http://localhost:5173', 'http://localhost:4173']
const PASSWORD_MINIMA = 8
const PASSWORD_MASSIMA = 72 // oltre, Supabase non la accetta

const indirizzo = Deno.env.get('SUPABASE_URL')!
const chiavi = Deno.env.get('SUPABASE_SECRET_KEYS')
const chiave: string =
  (chiavi && JSON.parse(chiavi).default) || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

class ErroreApi extends Error {
  constructor(
    readonly stato: number,
    readonly codice: string,
  ) {
    super(codice)
  }
}

async function api(metodo: string, percorso: string, corpo?: unknown) {
  const risposta = await fetch(indirizzo + percorso, {
    method: metodo,
    headers: {
      apikey: chiave,
      'content-type': 'application/json',
      // Le chiavi di vecchio tipo sono token e vanno anche qui; le nuove non lo sono.
      ...(chiave.startsWith('eyJ') && { authorization: `Bearer ${chiave}` }),
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  })
  const testo = await risposta.text()
  const dati = testo ? JSON.parse(testo) : null
  if (!risposta.ok) throw new ErroreApi(risposta.status, dati?.error_code ?? dati?.code ?? '')
  return dati
}

const chiama = (funzione: string, argomenti: Record<string, unknown>) =>
  api('POST', `/rest/v1/rpc/${funzione}`, argomenti)

async function attiva(codice: string, password: string) {
  const invito = await chiama('invito_prendi', { p_codice: codice })
  if (!invito) return await chiama('invito_leggi', { p_codice: codice })

  let creato: string | null = null
  try {
    if (invito.utente) {
      await api('PUT', `/auth/v1/admin/users/${invito.utente}`, { password })
      await chiama('invito_completa', { p_invito: invito.id, p_utente: invito.utente })
    } else {
      const utente = await api('POST', '/auth/v1/admin/users', {
        email: invito.email,
        password,
        email_confirm: true,
      })
      creato = utente.id
      await chiama('invito_completa', { p_invito: invito.id, p_utente: creato })
    }
  } catch (errore) {
    if (creato) await api('DELETE', `/auth/v1/admin/users/${creato}`)
    await chiama('invito_libera', { p_invito: invito.id })
    if (errore instanceof ErroreApi && errore.codice === 'weak_password')
      return { stato: 'password_debole' }
    throw errore
  }
  return { stato: 'attivato', email: invito.email }
}

Deno.serve(async (richiesta) => {
  const origine = richiesta.headers.get('origin') ?? ''
  const intestazioni = {
    'access-control-allow-origin': ORIGINI.includes(origine) ? origine : ORIGINI[0],
    'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods': 'POST',
    'cache-control': 'no-store',
    vary: 'origin',
  }
  const rispondi = (corpo: unknown, status = 200) =>
    Response.json(corpo, { status, headers: intestazioni })

  if (richiesta.method === 'OPTIONS') return new Response(null, { headers: intestazioni })
  if (richiesta.method !== 'POST') return rispondi({ stato: 'errore' }, 405)

  const dati = await richiesta.json().catch(() => null)
  const codice = dati?.codice
  if (typeof codice !== 'string' || !/^[0-9a-f]{48}$/.test(codice)) {
    return rispondi({ stato: 'sconosciuto' })
  }

  try {
    if (dati.password === undefined) {
      return rispondi(await chiama('invito_leggi', { p_codice: codice }))
    }
    const { password } = dati
    if (
      typeof password !== 'string' ||
      password.length < PASSWORD_MINIMA ||
      new TextEncoder().encode(password).length > PASSWORD_MASSIMA
    ) {
      return rispondi({ stato: 'password_debole' })
    }
    return rispondi(await attiva(codice, password))
  } catch (errore) {
    // Nei registri va solo il motivo, mai il codice, l'email o la password.
    console.error(
      'invito non riuscito',
      errore instanceof ErroreApi ? errore.stato : '',
      (errore as Error).message,
    )
    return rispondi({ stato: 'errore' }, 500)
  }
})
