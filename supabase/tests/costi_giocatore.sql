begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

-- Squadra e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'uno@example.com'), ('00000000-0000-0000-0000-000000000002', 'due@example.com');
insert into public.utenti (id, nome, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', false), ('00000000-0000-0000-0000-000000000002', 'Sospeso', true);
insert into public.giocatori (id, nome, reparto, ruoli)
  select 900000 + n, 'Giocatore ' || n, 'D', '{DC}' from generate_series(1, 4) n;
insert into public.tesseramenti (giocatore, squadra, prezzo)
  select 900000 + n, (select id from public.squadre where nome = 'Squadra Uno'), p
  from (values (1, 55), (2, 30), (3, 30), (4, 1)) v (n, p);
insert into public.contratti (tesseramento, al)
  select id, '2090-06-30' from public.tesseramenti where giocatore in (900002, 900003);
insert into public.fotografie (data, momento) values ('2025-08-20', 'agosto');
insert into public.fvm (fotografia, giocatore, valore) values ('2025-08-20', 900001, 80), ('2025-08-20', 900002, 37);

set local role anon;
select throws_ok('select * from public.costi', '42501', null, 'senza accesso i costi non si leggono');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select is_empty('select * from public.costi', 'chi è sospeso non li vede');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select results_eq('select giocatore, conferma, svincolo from public.costi where giocatore between 900001 and 900004 order by 1',
  $$ values (900001, 110, 28), (900002, null, 19), (900003, null, null), (900004, 2, 1) $$,
  'riferimento 55 costa 110; si recupera metà del prezzo, o metà del FVM sotto contratto, per eccesso');
reset role;
update public.parametri set valore = 100 where chiave = 'svincolo_percento' and stagione = 2026;
set local role authenticated;
select is((select svincolo from public.costi where giocatore = 900001), 55, 'le percentuali sono quelle dei parametri');

select * from finish();
rollback;
