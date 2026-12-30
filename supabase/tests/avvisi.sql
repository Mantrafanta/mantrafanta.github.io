begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- Squadre, persone e giocatori inventati, con le rose nei limiti.
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 5) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', null, false, true, false), ('00000000-0000-0000-0000-000000000002', 'Triumviro', null, true, false, false),
  ('00000000-0000-0000-0000-000000000003', 'Uno', pg_temp.sq('Uno'), false, false, false), ('00000000-0000-0000-0000-000000000004', 'Due', pg_temp.sq('Due'), true, false, false),
  ('00000000-0000-0000-0000-000000000005', 'Sospeso', null, false, false, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.avvisi(p_genere text) returns table (cosa text, titolo text) language sql as $$
  select x->>'cosa', x->>'titolo' from jsonb_array_elements(public.avvisi_leggi()) x where x->>'genere' = p_genere $$;
create function pg_temp.fra(n int) returns date language sql security definer as $$ select interno.oggi() + n $$;
grant select on sq to authenticated;
grant execute on all functions in schema pg_temp to authenticated;
insert into public.giocatori (id, nome, reparto, ruoli)
  select 900000 + n, 'Giocatore ' || n, case when n % 30 < 2 then 'P' else 'A' end, case when n % 30 < 2 then '{POR}'::text[] else '{PC}' end
  from generate_series(0, 59) n;
insert into public.tesseramenti (giocatore, squadra, prezzo) select id, pg_temp.sq(case when id < 900030 then 'Uno' else 'Due' end), 5 from public.giocatori where id >= 900000;
update public.stagioni set asta_il = null, dichiarazioni_al = null, contratti_al = null, clausole_dal = null;
-- La fase in corso non deve ancora cominciare.
create or replace function interno.fasi_elenco(p_stagione int) returns table (ordine int, fase text, nome text, quando text, dal date)
language sql stable as $$ select 5, 'dicembre', 'Prova', 'Domani', interno.oggi() + 1 $$;

select pg_temp.entra(5);
set local role authenticated;
select throws_ok('select public.avvisi_leggi()', '42501', null, 'chi è sospeso non vede niente');
select pg_temp.entra(3);
select is(public.avvisi_leggi(), '[]'::jsonb, 'se non c''è niente da fare non c''è nessun avviso');

-- Rosa fuori limite.
reset role;
update public.tesseramenti set al = interno.oggi() where giocatore = 900000;
set local role authenticated;
select results_eq($$ select * from pg_temp.avvisi('fare') $$, $$ values ('rosa', 'La tua rosa è fuori limite') $$);
select is(public.avvisi_leggi()->0->>'testo', '1 portiere, il minimo è 2');
select pg_temp.entra(1);
select is(public.avvisi_leggi(), '[]'::jsonb, 'ognuno vede gli avvisi della sua squadra');
reset role;
update public.tesseramenti set al = null where giocatore = 900000;

-- Dichiarazione estiva: sparisce quando è inviata, torna se è respinta.
update public.stagioni set asta_il = make_date(anno, 12, 31), dichiarazioni_al = now() + interval '1 hour' where anno = extract(year from interno.oggi());
insert into public.stagioni (anno, asta_il, dichiarazioni_al) select a, make_date(a, 12, 31), now() + interval '1 hour'
  from (select extract(year from interno.oggi())::int a) x where not exists (select from public.stagioni where anno = a);
select pg_temp.entra(3);
set local role authenticated;
select results_eq($$ select * from pg_temp.avvisi('fare') $$, $$ values ('estiva', 'Dichiarazione estiva da inviare') $$);
reset role;
insert into public.dichiarazioni (tipo, squadra, stagione, autore, stato, inviata_il)
  values ('estiva', pg_temp.sq('Uno'), interno.dichiarazioni_aperte(), '00000000-0000-0000-0000-000000000003', 'inviata', now());
set local role authenticated;
select is_empty($$ select * from pg_temp.avvisi('fare') $$, 'inviata, non c''è più niente da fare');
select pg_temp.entra(2);
select results_eq($$ select * from pg_temp.avvisi('fare') $$, $$ values ('approvazioni', '1 operazione da approvare') $$, 'tocca al Triumvirato');
reset role;
update public.dichiarazioni set stato = 'respinta', motivo = 'Troppi U21', decisa_il = now() where squadra = pg_temp.sq('Uno');
set local role authenticated;
select is_empty($$ select * from pg_temp.avvisi('fare') $$);
select pg_temp.entra(3);
select is((select x->>'testo' from jsonb_array_elements(public.avvisi_leggi()) x), 'Il Triumvirato l''ha respinta: Troppi U21');
reset role;
update public.stagioni set dichiarazioni_al = null;

-- Trattative: chi è coinvolto non le può approvare.
insert into public.sessioni (nome, dal, al) values ('Prova', interno.oggi() - 1, interno.oggi() + 20);
insert into public.trattative (proponente, altra, crediti_proponente, effetto_il, stato, sessione, autore, proposta_il)
  select pg_temp.sq('Uno'), pg_temp.sq('Due'), 4, interno.oggi(), 'proposta', max(id), '00000000-0000-0000-0000-000000000003', now() from public.sessioni;
create temp table tr as select max(id) as id from public.trattative;
grant select on tr to authenticated;
insert into public.trattative_giocatori (trattativa, giocatore, da) select id, 900031, pg_temp.sq('Due') from tr;
set local role authenticated;
select results_eq($$ select * from pg_temp.avvisi('info') $$, $$ values ('trattativa', 'Giocatore 31 per 4 cr') $$);
select pg_temp.entra(4);
select is_empty($$ select * from pg_temp.avvisi('fare') $$, 'un Triumviro coinvolto non la deve approvare');
select pg_temp.entra(2);
select results_eq($$ select * from pg_temp.avvisi('fare') $$, $$ values ('approvazioni', '1 operazione da approvare') $$);
reset role;
update public.trattative set stato = 'approvata', condizioni = '+3 se segna', controllo_il = interno.oggi() where id = (select id from tr);
set local role authenticated;
select results_eq($$ select * from pg_temp.avvisi('fare') $$, $$ values ('condizioni', 'Una trattativa con condizioni da controllare') $$);
select pg_temp.entra(3);
select results_eq($$ select x->>'titolo', (x->>'entro')::date from jsonb_array_elements(public.avvisi_leggi()) x $$,
  $$ values ('Condizioni di Giocatore 31 per 4 cr', pg_temp.fra(0)) $$);
reset role;
update public.trattative set condizioni_chiuse = true;

-- Scadenze vicine e chiusura del mercato.
insert into public.prestiti (tesseramento, squadra, al) select id, pg_temp.sq('Due'), interno.oggi() + 30 from public.tesseramenti where giocatore = 900005;
insert into public.prestiti (tesseramento, squadra, al) select id, pg_temp.sq('Due'), interno.oggi() + 31 from public.tesseramenti where giocatore = 900006;
update public.sessioni set al = interno.oggi() + 7 where dal = interno.oggi() - 1;
set local role authenticated;
select results_eq($$ select * from pg_temp.avvisi('info') $$, $$ values ('mercato', 'Il mercato sta per chiudere'), ('giocatore', 'Prestito di Giocatore 5') $$,
  'prima ciò che scade prima, entro 30 giorni');

-- La fase in corso.
reset role;
update public.sessioni set al = interno.oggi() + 20 where dal = interno.oggi() - 1;
create or replace function interno.fasi_elenco(p_stagione int) returns table (ordine int, fase text, nome text, quando text, dal date)
language sql stable as $$ select 5, 'dicembre', 'Prova', 'Oggi', interno.oggi() $$;
create or replace function interno.fase_voci(p_stagione int, p_fase text) returns table (
  voce text, titolo text, chi text, fatto boolean, nota text, indispensabile boolean) language plpgsql stable as $$
begin return query select v, 'Voce ' || v, c, f, null::text, false from (values ('a', 'admin', false), ('b', 'triumvirato', true), ('c', 'admin', false)) x (v, c, f); end $$;
set local role authenticated;
select pg_temp.entra(1);
select results_eq($$ select * from pg_temp.avvisi('fare') $$, $$ values ('stagione', 'Prova: mancano 2 voci') $$);
select is((select x->>'testo' from jsonb_array_elements(public.avvisi_leggi()) x), 'Voce a, Voce c');
select pg_temp.entra(2);
select is_empty($$ select * from pg_temp.avvisi('fare') $$, 'le voci dell''admin non sono del Triumvirato');
select pg_temp.entra(3);
select is_empty($$ select * from pg_temp.avvisi('fare') $$, 'e i presidenti non c''entrano');
reset role;
insert into public.fasi_eccezioni (stagione, fase, voce, motivo, autore) select 2026, 'dicembre', v, 'Prova', '00000000-0000-0000-0000-000000000002' from unnest(array['a', 'c']) v;
set local role authenticated;
select pg_temp.entra(1);
select is_empty($$ select * from pg_temp.avvisi('fare') $$);
select pg_temp.entra(2);
select results_eq($$ select * from pg_temp.avvisi('fare') $$, $$ values ('stagione', 'Fase da chiudere: Prova') $$);
select lives_ok('select public.avvisi_leggi()');

select * from finish();
rollback;
