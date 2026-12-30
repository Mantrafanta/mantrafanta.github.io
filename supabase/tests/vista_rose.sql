begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

-- Squadre e giocatori inventati. L'asta è il 20 agosto 2026: è U21 chi è nato dopo il 20 agosto 2004.
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'uno@example.com'), ('00000000-0000-0000-0000-000000000002', 'due@example.com');
insert into public.utenti (id, nome, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', false), ('00000000-0000-0000-0000-000000000002', 'Sospeso', true);
update public.stagioni set asta_il = '2026-08-20' where anno = 2026;
insert into public.giocatori (id, nome, reparto, ruoli, nato_il) values
  (900001, 'Compie 22 anni', 'D', '{DC}', '2004-08-20'), (900002, 'Il giorno dopo', 'D', '{DC}', '2004-08-21'),
  (900003, 'Senza data', 'D', '{DC}', null), (900004, 'Uscito', 'D', '{DC}', null), (900005, 'In arrivo', 'D', '{DC}', null);
insert into public.tesseramenti (giocatore, squadra, prezzo, dal, al) values
  (900001, pg_temp.sq('Uno'), 10, null, null), (900002, pg_temp.sq('Uno'), 20, null, null),
  (900003, pg_temp.sq('Uno'), 30, null, null), (900004, pg_temp.sq('Uno'), 40, null, current_date - 5),
  (900005, pg_temp.sq('Uno'), 50, current_date + 5, null);
insert into public.prestiti (tesseramento, squadra, dal, al)
select id, pg_temp.sq('Due'), null::date, current_date + 5 from public.tesseramenti where giocatore = 900001
union all select id, pg_temp.sq('Due'), null, current_date - 5 from public.tesseramenti where giocatore = 900002;
-- La stagione cambia il 1° luglio: un "2 ANNI" scade alla fine di quella in corso, un "3 ANNI" l'anno dopo.
create function pg_temp.giugno(n int) returns date language sql as $$
  select make_date(extract(year from (now() at time zone 'Europe/Rome')::date - interval '6 months')::int + n, 6, 30) $$;
insert into public.contratti (tesseramento, al)
select id, pg_temp.giugno(0) from public.tesseramenti where giocatore = 900002
union all select id, pg_temp.giugno(2) from public.tesseramenti where giocatore = 900003
union all select id, pg_temp.giugno(1) from public.tesseramenti where giocatore = 900001;
insert into public.fotografie (data, momento) values ('2025-06-10', 'giugno'), ('2025-08-20', 'agosto');
insert into public.fvm (fotografia, giocatore, valore) values ('2025-06-10', 900001, 11), ('2025-08-20', 900001, 12);

set local role anon;
select throws_ok('select * from public.rose', '42501', null, 'senza accesso le rose non si leggono');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select is_empty('select * from public.rose', 'chi è sospeso non vede niente');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
create temp table r as select * from public.rose where giocatore between 900001 and 900005;
reset role;
select results_eq('select giocatore from r order by 1', 'values (900001), (900002), (900003)', 'chi è uscito o deve arrivare non è in rosa');
select results_eq('select proprietaria, squadra from r where giocatore = 900001', $$ select pg_temp.sq('Uno'), pg_temp.sq('Due') $$, 'chi è in prestito sta nell''altra rosa');
select results_eq('select squadra, prestito_al from r where giocatore = 900002', $$ select pg_temp.sq('Uno'), null::date $$, 'finito il prestito torna da solo');
select is((select contratto_al from r where giocatore = 900002), null, 'un contratto scaduto non compare');
select is((select contratto_al from r where giocatore = 900003), pg_temp.giugno(2), 'uno in corso sì');
select results_eq('select contratto_anni from r order by giocatore', 'values (2), (null), (3)', 'con la sua durata');
select is((select fvm from r where giocatore = 900001), 12, 'il FVM è l''ultimo salvato');
select results_eq('select u21 from r order by giocatore', 'values (false), (true), (null)', 'è U21 chi il giorno dell''asta non ha ancora 22 anni');
select is((select count(*)::int from r where fvm is null), 2, 'il FVM mancante resta vuoto');

select * from finish();
rollback;
