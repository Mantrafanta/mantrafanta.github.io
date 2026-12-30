-- Base sicura: niente è leggibile o modificabile dall'esterno finché una modifica
-- successiva non lo permette in modo esplicito.
-- Supabase di solito fa il contrario: apre ogni nuova tabella e funzione di "public"
-- a chi ha la chiave pubblicabile, che in questo progetto è nel codice pubblico.

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;
-- Postgres concede l'esecuzione a tutti: va tolta a livello generale, non per schema.
alter default privileges for role postgres
  revoke execute on functions from public;

-- Funzioni e tabelle di servizio: lo schema non è esposto dalle API.
create schema interno;
revoke all on schema interno from public;
comment on schema interno is 'Funzioni e dati di servizio, non raggiungibili dalle API';
