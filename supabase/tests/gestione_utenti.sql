begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- Persone e squadre inventate
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due'), ('Squadra Tre');
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 4) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin)
select ('00000000-0000-0000-0000-00000000000' || v.n)::uuid, v.nome,
  (select id from public.squadre where squadre.nome = v.squadra), v.triumvirato, v.admin
from (values
  (1, 'Presidente', 'Squadra Uno', false, false),
  (2, 'Triumviro', 'Squadra Due', true, false),
  (3, 'Admin', null, false, true)
) as v (n, nome, squadra, triumvirato, admin);

create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.u(n int) returns uuid language sql as $$
  select ('00000000-0000-0000-0000-00000000000' || n)::uuid
$$;
grant execute on function pg_temp.entra(int), pg_temp.u(int) to authenticated, anon;
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due', 'Squadra Tre');
create temp table codici (nome text, codice text);
grant select on sq to authenticated;
grant all on codici to authenticated;

set local role anon;
select throws_ok('select public.accessi_elenco()', '42501', null, 'senza accesso l''elenco è chiuso');

-- Nemmeno il Triumvirato gestisce gli accessi.
set local role authenticated;
select pg_temp.entra(2);
select throws_ok('select public.accessi_elenco()', '42501', 'Questa operazione spetta all''admin', 'il Triumvirato non vede le email');
select throws_ok($$ select public.invito_crea('X', 'x@example.com', null, true, true) $$, '42501', 'Questa operazione spetta all''admin', 'non invita');
select throws_ok('select public.invito_rinnova(1)', '42501', 'Questa operazione spetta all''admin', 'non rinnova inviti');
select throws_ok('select public.invito_annulla(1)', '42501', 'Questa operazione spetta all''admin', 'non annulla inviti');
select throws_ok('select public.utente_link_password(pg_temp.u(3))', '42501', 'Questa operazione spetta all''admin', 'non cambia la password di altri');
select throws_ok($$ select public.utente_modifica(pg_temp.u(2), 'Triumviro', null, true, true, false) $$, '42501',
  'Questa operazione spetta all''admin', 'e non si nomina admin');

select pg_temp.entra(3);
select throws_ok($$ select public.invito_crea(' ', 'x@example.com', null, false, false) $$, 'Scrivi il nome', 'il nome serve');
select throws_ok($$ select public.invito_crea('X', 'senza-chiocciola', null, false, false) $$, 'L''email non è valida', 'e anche un''email vera');
select lives_ok($$ insert into codici select 'primo', public.invito_crea('Marta', 'Marta@example.com', id, true, false)
  from sq where nome = 'Squadra Tre' $$, 'l''admin invita');
select is(public.accessi_elenco()->'inviti'->0->>'email', 'marta@example.com', 'l''invito aperto è in elenco');
select lives_ok($$ insert into codici select 'secondo', public.invito_rinnova((public.accessi_elenco()->'inviti'->0->>'id')::bigint) $$,
  'un invito si rinnova');
select is(jsonb_array_length(public.accessi_elenco()->'inviti'), 1, 'e in elenco resta solo quello nuovo');

reset role;
select is((select string_agg(public.invito_leggi(codice)->>'stato', ', ' order by nome) from codici), 'annullato, valido',
  'il link di prima non vale più');
select is((select creato_da from interno.inviti where annullato_il is null), pg_temp.u(3), 'resta scritto chi ha invitato');
select ok((select triumvirato and not admin from interno.inviti where annullato_il is null), 'e i ruoli scelti');

set local role authenticated;
select lives_ok($$ select public.invito_annulla((public.accessi_elenco()->'inviti'->0->>'id')::bigint) $$, 'un invito si annulla');
select is(jsonb_array_length(public.accessi_elenco()->'inviti'), 0, 'e sparisce dall''elenco');
select is(length(public.utente_link_password(pg_temp.u(1))), 48, 'l''admin crea un link per la password');
select is(jsonb_array_length(public.accessi_elenco()->'inviti'), 0, 'che non compare tra gli inviti');

select throws_ok($$ select public.utente_modifica(pg_temp.u(1), 'Presidente', id, false, false, false) from sq where nome = 'Squadra Due' $$,
  'Questa squadra ha già un presidente', 'una squadra occupata non si assegna');
select throws_ok($$ select public.utente_modifica(pg_temp.u(3), 'Admin', null, false, false, false) $$,
  'Deve restare almeno un admin attivo', 'l''ultimo admin non si toglie il ruolo');
select throws_ok($$ select public.utente_modifica(pg_temp.u(3), 'Admin', null, false, true, true) $$,
  'Deve restare almeno un admin attivo', 'e non si sospende');
select throws_ok($$ select public.utente_modifica(pg_temp.u(4), 'X', null, false, false, false) $$, 'Utente inesistente',
  'chi non è stato invitato non si modifica');

select public.utente_modifica(pg_temp.u(1), ' Presidente Nuovo ', null, false, true, false);
select results_eq($$ select nome, squadra, admin from public.utenti where id = pg_temp.u(1) $$,
  $$ values ('Presidente Nuovo', null::int, true) $$, 'nome, squadra e ruoli si modificano');
select lives_ok($$ select public.utente_modifica(pg_temp.u(3), 'Admin', null, false, true, true) $$,
  'con un altro admin attivo ci si può sospendere');
select throws_ok('select public.accessi_elenco()', '42501', null, 'e la sospensione vale subito');

select * from finish();
rollback;
