begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- Persone e squadre inventate
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 5) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin, sospeso)
select ('00000000-0000-0000-0000-00000000000' || v.n)::uuid, v.nome,
  (select id from public.squadre where squadre.nome = v.squadra), v.triumvirato, v.admin, v.sospeso
from (values
  (1, 'Presidente', 'Squadra Uno', false, false, false),
  (2, 'Triumviro', 'Squadra Due', true, false, false),
  (3, 'Admin', null, false, true, false),
  (4, 'Sospeso', null, true, true, true)
) as v (n, nome, squadra, triumvirato, admin, sospeso);
-- Il numero 5 ha un account ma non è stato invitato: non deve vedere niente.

create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
grant execute on function pg_temp.entra(int) to authenticated;
create temp table squadra_di as
  select s.nome, s.id from public.squadre s where s.nome in ('Squadra Uno', 'Squadra Due');
grant select on squadra_di to authenticated;

select throws_ok($$ insert into public.utenti (id, nome, squadra)
  select '00000000-0000-0000-0000-000000000005', 'Doppio', id from squadra_di where nome = 'Squadra Uno' $$,
  '23505', null, 'una squadra ha un solo presidente');

set local role anon;
select throws_ok('select * from public.squadre', '42501', null, 'senza accesso non si leggono le squadre');
select throws_ok('select * from public.utenti', '42501', null, 'senza accesso non si leggono gli utenti');
select throws_ok('select accesso.attivo()', '42501', null, 'senza accesso non si usano le funzioni dei permessi');

set local role authenticated;
select pg_temp.entra(1);
select is((select count(*)::int from public.squadre where nome like 'Squadra %'), 2, 'un presidente vede tutte le squadre');
select isnt_empty('select * from public.parametri', 'un presidente vede i parametri');
select isnt_empty('select * from public.stagioni', 'un presidente vede le stagioni');
select is((select count(*)::int from public.utenti), 4, 'un presidente vede chi c''è nella Lega');
select throws_ok($$ select email from auth.users $$, '42501', null, 'ma non le email');
select lives_ok($$ select accesso.richiedi_squadra(id) from squadra_di where nome = 'Squadra Uno' $$,
  'un presidente può agire per la propria squadra');
select throws_ok($$ select accesso.richiedi_squadra(id) from squadra_di where nome = 'Squadra Due' $$, '42501', null,
  'un presidente non può agire per un''altra squadra');
select throws_ok('select accesso.richiedi_squadra(null)', '42501', null, 'né senza indicare la squadra');
select throws_ok('select accesso.richiedi_triumvirato()', '42501', null, 'un presidente non è del Triumvirato');
select throws_ok('select accesso.richiedi_admin()', '42501', null, 'un presidente non è admin');
select throws_ok($$ update public.squadre set nome = 'Mia' where nome = 'Squadra Due' $$, '42501', null,
  'un presidente non modifica un''altra squadra');
select throws_ok($$ update public.utenti set admin = true where nome = 'Presidente' $$, '42501', null,
  'un presidente non si dà un ruolo');
select throws_ok($$ update public.parametri set valore = 60 where chiave = 'rosa_max' $$, '42501', null,
  'un presidente non cambia i parametri');

select pg_temp.entra(2);
select lives_ok('select accesso.richiedi_triumvirato()', 'il Triumvirato è riconosciuto');
select throws_ok('select accesso.richiedi_admin()', '42501', null, 'il Triumvirato non è admin');

select pg_temp.entra(3);
select lives_ok('select accesso.richiedi_admin()', 'l''admin è riconosciuto');
select throws_ok('select accesso.richiedi_triumvirato()', '42501', null, 'l''admin non è del Triumvirato');
select throws_ok('select accesso.richiedi_squadra(null)', '42501', null, 'un admin senza squadra non agisce per nessuna');

select pg_temp.entra(4);
select is_empty('select * from public.squadre', 'chi è sospeso non vede niente');
select ok(not accesso.admin() and not accesso.triumvirato(), 'chi è sospeso perde i ruoli');

select pg_temp.entra(5);
select is_empty('select * from public.utenti', 'chi ha un account ma non è invitato non vede niente');

reset role;
-- Valgono per tutte le tabelle presenti e future.
select is_empty(
  $$ select table_name, privilege_type from information_schema.role_table_grants
     where table_schema in ('public', 'interno') and grantee in ('anon', 'authenticated', 'PUBLIC')
       and privilege_type <> 'SELECT' $$,
  'nessuno scrive direttamente nelle tabelle: solo funzioni');
select is_empty(
  $$ select p.oid::regprocedure from pg_proc p
     where p.pronamespace in ('public'::regnamespace, 'accesso'::regnamespace) and p.prosecdef
       and not coalesce(p.proconfig, '{}') @> array['search_path=""'] $$,
  'le funzioni con permessi elevati hanno il percorso di ricerca bloccato');

select * from finish();
rollback;
