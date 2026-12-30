begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

-- Dieci squadre e persone inventate; siamo a settembre 2026.
create or replace function interno.oggi() returns date language sql stable as $$ select date '2026-09-10' $$;
insert into public.squadre (nome) select 'Squadra ' || chr(64 + n) from generate_series(1, 10) n;
create temp table sq as select ascii(right(nome, 1)) - 64 as n, id from public.squadre where nome ~ '^Squadra [A-J]$';
create function pg_temp.sq(p int) returns int language sql as $$ select id from sq where n = p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 2) n;
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true), ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.saldo(p int) returns int language sql as $$
  select (coalesce((select sum(importo) from public.cassa_conti where squadra = pg_temp.sq(p)), 0)
    + coalesce((select sum(importo) from public.cassa where squadra = pg_temp.sq(p)), 0))::int $$;
grant select on sq to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.entra(2);
select throws_ok($$ select public.cassa_registra('versamento', array[pg_temp.sq(1)], 4000, '2026-09-05', null) $$, '42501', null, 'i pagamenti li scrive l''admin');
select throws_ok('select public.cassa_correggi(1, ''Prova'')', '42501', null, 'e li corregge l''admin');
select throws_ok('select public.aste_paganti_salva(array[1])', '42501', null, 'anche chi paga le aste');
select pg_temp.entra(1);
select is((select sum(importo)::int from public.cassa_conti), -1000, 'all''inizio ognuna deve solo 1 euro per la ULMI');
select throws_ok($$ select public.aste_paganti_salva(array[pg_temp.sq(1)]) $$, 'Le aste le paga la seconda metà della classifica: scegli 5 squadre');
select lives_ok($$ select public.aste_paganti_salva((select array_agg(id) from sq where n in (1, 2, 3, 4, 5))) $$);
select lives_ok($$ select public.aste_paganti_salva((select array_agg(id) from sq where n in (1, 2, 3, 4, 6))) $$, 'si può cambiare');
select results_eq('select pg_temp.saldo(n) from unnest(array[1, 5, 6]) n', 'values (-4100), (-100), (-4100)', 'come nel foglio: −41 euro e −1 euro');

select throws_ok($$ select public.cassa_registra('versamento', '{}', 4000, '2026-09-05', null) $$, 'Scegli almeno una squadra');
select throws_ok($$ select public.cassa_registra('versamento', array[pg_temp.sq(1)], -4000, '2026-09-05', null) $$, 'L''importo deve essere tra 0,01 e 10.000 euro');
select throws_ok($$ select public.cassa_registra('versamento', array[pg_temp.sq(1)], 4000, '2026-09-11', null) $$, 'La data deve essere nella stagione 2026/27 e non nel futuro');
select throws_ok($$ select public.cassa_registra('altro', array[pg_temp.sq(1)], 4000, '2026-09-05', null) $$, 'Scegli se è un versamento, un rimborso o un premio');
select lives_ok($$ select public.cassa_registra('versamento', array[pg_temp.sq(1), pg_temp.sq(5)], 4000, '2026-09-05', ' Quota ') $$, 'più squadre insieme');
select results_eq('select pg_temp.saldo(n) from unnest(array[1, 5]) n', 'values (-100), (3900)');
select lives_ok($$ select public.cassa_correggi((select id from public.cassa where squadra = pg_temp.sq(5)), 'Non era lei') $$);
select is(pg_temp.saldo(5), -100, 'la correzione è un pagamento contrario');
select throws_ok($$ select public.cassa_correggi((select id from public.cassa where squadra = pg_temp.sq(5) and corregge is null), 'Di nuovo') $$,
  'Questo pagamento è già stato corretto');
select throws_ok($$ select public.cassa_correggi((select id from public.cassa where corregge is not null), 'Di nuovo') $$, 'Questo pagamento non si può correggere');
reset role;
select throws_ok('delete from public.cassa', 'Un movimento non si modifica e non si cancella: si corregge con un movimento contrario');
select is((select count(*)::int from public.movimenti where creato_il = now()), 0, 'gli euro non diventano mai crediti');

-- A fine stagione: posizione = numero della squadra, 8 pareggi e 12 sconfitte per tutte.
insert into public.dati_leghe (stagione, momento, squadra, gol, posizione, pareggiate, perse, gettoni, a_mano, data, autore)
  select 2026, 'giugno', id, 0, n, 8, 12, 0, true, '2027-06-08', '00000000-0000-0000-0000-000000000001' from sq;
set local role authenticated;
select results_eq($$ select voce, quanti, importo from public.cassa_conti where squadra = pg_temp.sq(1) order by voce $$,
  $$ values ('aste', 4, -4000), ('pareggi', 8, -400), ('premio', 1, 20000), ('sconfitte', 12, -1200), ('ulmi', 1, -100) $$, 'tutte le voci della prima');
select results_eq($$ select squadra, importo from public.cassa_conti where voce = 'premio' order by quanti $$,
  $$ values (pg_temp.sq(1), 20000), (pg_temp.sq(2), 12000), (pg_temp.sq(3), 7000) $$, 'premi solo ai primi tre');
select is(pg_temp.saldo(1), 18300, '40 versati − 57 dovuti + 200 di premio');
select public.cassa_registra('premio', array[pg_temp.sq(1)], 18300, '2026-09-10', null);
select is(pg_temp.saldo(1), 0, 'pagato il premio, i conti sono pari');
select is((select sum(importo)::int from public.cassa), -14300, 'quello che resta in cassa');

-- La stagione dopo le aste le pagano dalla sesta in giù, e il resto si porta avanti.
reset role;
update public.stagioni set stato = 'chiusa' where anno = 2026;
update public.stagioni set stato = 'in_corso' where anno = 2027;
set local role authenticated;
select results_eq($$ select sq.n, c.importo from public.cassa_conti c join sq on sq.id = c.squadra where voce = 'aste' and stagione = 2027 order by 1 $$,
  'values (6, -4000), (7, -4000), (8, -4000), (9, -4000), (10, -4000)');
select is(pg_temp.saldo(5), -100 - 1600 - 100, 'il saldo comprende la stagione prima');
select throws_ok('select public.aste_paganti_salva(array[1])', 'Chi paga le aste lo decide già la classifica finale della stagione scorsa');

select * from finish();
rollback;
