begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

-- Squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'uno@example.com'), ('00000000-0000-0000-0000-000000000002', 'due@example.com');
insert into public.utenti (id, nome, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', false), ('00000000-0000-0000-0000-000000000002', 'Sospeso', true);
insert into public.giocatori (id, nome, reparto, ruoli)
  select 900000 + n, 'Giocatore ' || n, 'D', '{DC}' from generate_series(1, 4) n;
-- L'esempio del regolamento: 620 + 20 + 15 + 10 + 5 - 40 = 630
insert into public.tesseramenti (giocatore, squadra, prezzo, al) values
  (900001, pg_temp.sq('Uno'), 600, null), (900002, pg_temp.sq('Uno'), 20, null), (900003, pg_temp.sq('Uno'), 99, current_date - 5);
insert into public.prestiti (tesseramento, squadra, al)
  select id, pg_temp.sq('Due'), current_date + 30 from public.tesseramenti where giocatore = 900002;
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo)
select 2026, pg_temp.sq('Uno'), current_date - 1, c, 'Esempio', i from (values
  ('residuo', 20), ('gol', 15), ('trattativa', 10), ('nba', 5), ('conferma', -40)) v (c, i);
create function pg_temp.budget(p text) returns table (attuale int, previsto int) language sql as $$
  select sum(attuale)::int, sum(previsto)::int from public.budget where squadra = pg_temp.sq(p) $$;
grant select on sq to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

set local role anon;
select throws_ok('select * from public.budget', '42501', null, 'senza accesso i budget non si leggono');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select is_empty('select * from public.budget', 'chi è sospeso non li vede');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select results_eq($$ select * from pg_temp.budget('Uno') $$, 'values (630, 630)', 'l''esempio del regolamento dà 630');
select results_eq($$ select attuale from public.budget where squadra = pg_temp.sq('Uno') and voce = 'valore_rosa' $$, 'values (620)',
  'chi è in prestito conta per chi lo possiede, chi è uscito non conta');
select is_empty($$ select * from public.budget where squadra = pg_temp.sq('Due') $$, 'chi lo riceve non lo conta');

-- Ciò che è registrato con una data futura
reset role;
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo)
  values (2026, pg_temp.sq('Uno'), current_date + 10, 'trattativa', 'Rata', -6), (2027, pg_temp.sq('Uno'), current_date, 'gol', 'Altra stagione', 99);
update public.tesseramenti set al = current_date + 10 where giocatore = 900001;
insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (900001, pg_temp.sq('Due'), 600, current_date + 10);
set local role authenticated;
select results_eq($$ select * from pg_temp.budget('Uno') $$, 'values (630, 24)',
  'conta solo nel previsto; le altre stagioni non contano');
select results_eq($$ select * from pg_temp.budget('Due') $$, 'values (0, 600)', 'e chi compra lo vede arrivare');
select results_eq($$ select attuale, previsto from public.budget where squadra = pg_temp.sq('Uno') and voce = 'trattativa' $$,
  'values (10, 4)', 'ogni voce ha i suoi due valori');

select * from finish();
rollback;
