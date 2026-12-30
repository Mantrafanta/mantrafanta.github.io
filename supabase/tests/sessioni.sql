begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- Persone inventate
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'uno@example.com'), ('00000000-0000-0000-0000-000000000002', 'due@example.com');
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Triumviro', true, false), ('00000000-0000-0000-0000-000000000002', 'Admin', false, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.fra(n int) returns date language sql as $$ select (now() at time zone 'Europe/Rome')::date + n $$;
create function pg_temp.s(p text) returns int language sql security definer as $$ select id from public.sessioni where nome = p $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

select throws_ok('select interno.richiedi_mercato_aperto()',
  'Il mercato è chiuso: puoi solo salvare una bozza', 'senza sessioni il mercato è chiuso');

set local role anon;
select throws_ok('select * from public.sessioni', '42501', null, 'senza accesso le sessioni non si leggono');
select throws_ok($$ select public.sessione_salva(null, 'Prova', pg_temp.fra(0), null) $$, '42501', null, 'e non si aprono');
set local role authenticated;
select pg_temp.entra(2);
select throws_ok($$ select public.sessione_salva(null, 'Prova', pg_temp.fra(0), null) $$, '42501',
  'Questa operazione spetta al Triumvirato', 'l''admin non apre il mercato');
select throws_ok($$ select public.sessione_elimina(1) $$, '42501', null, 'e non elimina una sessione');

select pg_temp.entra(1);
select throws_ok($$ select public.sessione_salva(null, ' ', pg_temp.fra(0), null) $$, 'Scrivi il nome della sessione');
select throws_ok($$ select public.sessione_salva(null, 'Prova', pg_temp.fra(5), pg_temp.fra(4)) $$, 'L''ultimo giorno viene prima del primo');
select throws_ok($$ select public.sessione_salva(null, 'Prova', pg_temp.fra(-5), pg_temp.fra(-1)) $$, 'L''ultimo giorno è già passato');
select lives_ok($$ select public.sessione_salva(null, 'Futura', pg_temp.fra(10), pg_temp.fra(20)) $$, 'una sessione si programma');
reset role;
select is(interno.sessione_aperta(), null, 'finché non inizia il mercato resta chiuso');
set local role authenticated;
select throws_ok($$ select public.sessione_salva(null, 'Invernale', pg_temp.fra(-2), null) $$,
  'In queste date c''è già un''altra sessione', 'due sessioni non si sovrappongono, nemmeno senza ultimo giorno');
select lives_ok($$ select public.sessione_salva(null, 'Invernale', pg_temp.fra(-2), pg_temp.fra(0)) $$, 'una sessione può essere già iniziata');
reset role;
select is(interno.richiedi_mercato_aperto(), pg_temp.s('Invernale'), 'l''ultimo giorno il mercato è ancora aperto');
set local role authenticated;
select throws_ok($$ select public.sessione_salva(pg_temp.s('Invernale'), 'Invernale', pg_temp.fra(-3), null) $$,
  'La sessione è già iniziata: il primo giorno non si cambia');
select lives_ok($$ select public.sessione_salva(pg_temp.s('Invernale'), 'Invernale', pg_temp.fra(-2), pg_temp.fra(7)) $$, 'l''ultimo giorno sì');
select throws_ok($$ select public.sessione_elimina(pg_temp.s('Invernale')) $$,
  'Si elimina solo una sessione non ancora iniziata: di questa puoi cambiare l''ultimo giorno');
select lives_ok($$ select public.sessione_elimina(pg_temp.s('Futura')) $$, 'una futura si elimina');
reset role;
update public.sessioni set al = pg_temp.fra(-1);
set local role authenticated;
select throws_ok($$ select public.sessione_salva(pg_temp.s('Invernale'), 'Invernale', pg_temp.fra(-2), pg_temp.fra(3)) $$,
  'Questa sessione è finita: per riaprire il mercato creane una nuova');

select * from finish();
rollback;
