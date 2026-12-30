// Prova l'accesso dall'inizio alla fine su Supabase locale: database, funzione "invito" e login.
// Si avvia con "npm run db:prove-accesso", dopo "npm run db:avvia".
import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, expect, test } from 'vitest'

const stato = JSON.parse(
  execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }),
) as Record<string, string>
const { API_URL, DB_URL, PUBLISHABLE_KEY } = stato as Record<
  'API_URL' | 'DB_URL' | 'PUBLISHABLE_KEY',
  string
>
if (!DB_URL.includes('127.0.0.1')) throw new Error('Queste prove girano solo in locale')

const sql = (q: string) =>
  execFileSync('psql', [DB_URL, '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', q], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
const nuovoClient = () =>
  createClient(API_URL, PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
const invito = async (corpo: unknown) => {
  const r = await fetch(`${API_URL}/functions/v1/invito`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  })
  return (await r.json()) as Record<string, unknown>
}
const crea = (nome: string, email: string, squadra: string | null) =>
  sql(
    `select interno.crea_invito('${nome}', '${email}', ${squadra ? `(select id from public.squadre where nome = '${squadra}')` : 'null'}, false, false, null)`,
  )

// Le prove del database partono da zero: qui non deve restare niente.
const pulisci = () =>
  sql(`delete from interno.inviti; delete from public.utenti; delete from auth.users;
       delete from public.squadre_nomi where squadra in (select id from public.squadre where nome like 'Squadra %');
       delete from public.squadre where nome like 'Squadra %'`)

beforeAll(() => {
  pulisci()
  sql(`insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due'), ('Squadra Tre')`)
})
afterAll(pulisci)

test('un invito attiva l’accesso una volta sola', async () => {
  const codice = crea('Marta', 'Marta@Example.com ', 'Squadra Uno')
  expect(await invito({ codice })).toEqual({
    stato: 'valido',
    nome: 'Marta',
    email: 'marta@example.com',
    squadra: 'Squadra Uno',
    nuovo: true,
  })
  expect(await invito({ codice, password: 'corta' })).toEqual({ stato: 'password_debole' })
  expect(await invito({ codice })).toMatchObject({ stato: 'valido' })

  const insieme = await Promise.all([
    invito({ codice, password: 'prova-inventata-1' }),
    invito({ codice, password: 'prova-inventata-2' }),
  ])
  expect(insieme.map((r) => r.stato).sort()).toEqual(['attivato', 'usato'])
  const buona = insieme[0]!.stato === 'attivato' ? 'prova-inventata-1' : 'prova-inventata-2'
  expect(await invito({ codice })).toEqual({ stato: 'usato' })

  const db = nuovoClient()
  expect((await db.from('squadre').select('nome')).error?.code).toBe('42501')
  const { error } = await db.auth.signInWithPassword({
    email: 'marta@example.com',
    password: buona,
  })
  expect(error).toBeNull()
  const { data } = await db.from('utenti').select('nome, squadre(nome)')
  expect(data).toEqual([{ nome: 'Marta', squadre: { nome: 'Squadra Uno' } }])
  expect((await db.from('utenti').update({ admin: true }).eq('nome', 'Marta')).error?.code).toBe(
    '42501',
  )
  expect((await db.rpc('invito_leggi', { p_codice: codice })).error).not.toBeNull()
})

test('un link scaduto, sostituito o inventato viene rifiutato con il motivo', async () => {
  const primo = crea('Luca', 'luca@example.com', 'Squadra Due')
  const secondo = crea('Luca', 'luca@example.com', 'Squadra Due')
  expect(await invito({ codice: primo, password: 'prova-inventata' })).toEqual({
    stato: 'annullato',
  })

  sql(`update interno.inviti set scade_il = now() where impronta = interno.impronta('${secondo}')`)
  expect(await invito({ codice: secondo, password: 'prova-inventata' })).toEqual({
    stato: 'scaduto',
  })

  expect(await invito({ codice: 'f'.repeat(48) })).toEqual({ stato: 'sconosciuto' })
  expect(await invito({ codice: "' or true --" })).toEqual({ stato: 'sconosciuto' })
  expect(sql(`select count(*) from auth.users where email = 'luca@example.com'`)).toBe('0')
})

test('se l’attivazione non riesce non resta niente a metà e il link vale ancora', async () => {
  const codice = crea('Sara', 'sara@example.com', 'Squadra Tre')
  // Nel frattempo la squadra viene data a un'altra persona.
  sql(
    `update public.utenti set squadra = (select id from public.squadre where nome = 'Squadra Tre') where nome = 'Marta'`,
  )
  expect(await invito({ codice, password: 'prova-inventata' })).toEqual({ stato: 'errore' })
  expect(sql(`select count(*) from auth.users where email = 'sara@example.com'`)).toBe('0')
  expect(await invito({ codice })).toMatchObject({ stato: 'valido' })
})

test('un link per la password la cambia e chiude le sessioni aperte', async () => {
  const id = sql(`select id from public.utenti where nome = 'Marta'`)
  const codice = sql(`select interno.crea_link_password('${id}', null)`)
  expect(await invito({ codice })).toMatchObject({ stato: 'valido', nuovo: false })
  expect(await invito({ codice, password: 'prova-nuova-3' })).toMatchObject({ stato: 'attivato' })
  expect(sql(`select count(*) from auth.sessions where user_id = '${id}'`)).toBe('0')

  const db = nuovoClient()
  const entra = (password: string) =>
    db.auth.signInWithPassword({ email: 'marta@example.com', password })
  expect((await entra('prova-inventata-1')).error?.code).toBe('invalid_credentials')
  expect((await entra('prova-inventata-2')).error?.code).toBe('invalid_credentials')
  expect((await entra('prova-nuova-3')).error).toBeNull()

  sql(`update public.utenti set sospeso = true where id = '${id}'`)
  expect((await db.from('squadre').select('nome')).data).toEqual([])
  expect(() => sql(`select interno.crea_link_password('${id}', null)`)).toThrow(/sospeso/)
})

test('non esiste la registrazione libera', async () => {
  const { error } = await nuovoClient().auth.signUp({
    email: 'estraneo@example.com',
    password: 'prova-inventata',
  })
  expect(error?.code).toBe('signup_disabled')
})
