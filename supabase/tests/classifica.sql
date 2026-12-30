begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- Persone e squadre inventate. Le altre squadre, se ci sono, non servono: qui ne bastano due.
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 3) n;
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true),
  ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false),
  ('00000000-0000-0000-0000-000000000003', 'Presidente', false, false);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
-- Due squadre che si affrontano a ogni giornata: ciò che vince una lo perde l'altra.
create function pg_temp.righe(p_vinte int, p_pari int, p_perse int, p_gol_uno int, p_gol_due int) returns jsonb language sql as $$
  select jsonb_build_array(
    jsonb_build_object('squadra', pg_temp.sq('Uno'), 'posizione', 1, 'giocate', p_vinte + p_pari + p_perse,
      'vinte', p_vinte, 'pareggiate', p_pari, 'perse', p_perse, 'gol', p_gol_uno),
    jsonb_build_object('squadra', pg_temp.sq('Due'), 'posizione', 2, 'giocate', p_vinte + p_pari + p_perse,
      'vinte', p_perse, 'pareggiate', p_pari, 'perse', p_vinte, 'gol', p_gol_due)) $$;
create function pg_temp.carica(p_momento text, p_righe jsonb) returns int language sql as $$
  select public.classifica_importa('classifica.xlsx', repeat('c', 64), p_momento, p_righe) $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok($$ select pg_temp.carica('gennaio', pg_temp.righe(5, 5, 4, 20, 18)) $$, '42501', null, 'senza accesso non si carica');
set local role authenticated;
select pg_temp.entra(2);
select throws_ok($$ select pg_temp.carica('gennaio', pg_temp.righe(5, 5, 4, 20, 18)) $$, '42501', null, 'il Triumvirato nemmeno');
select pg_temp.entra(1);
select throws_ok($$ select pg_temp.carica(null, pg_temp.righe(5, 5, 4, 20, 18)) $$, 'Scegli se è la classifica di gennaio o di giugno');
select throws_ok($$ select pg_temp.carica('gennaio', pg_temp.righe(5, 5, 4, 20, 18) - 1) $$,
  'Nella classifica servono tutte le 2 squadre, con posizioni da 1 a 2', 'manca una squadra');
select throws_ok($$ select pg_temp.carica('gennaio', jsonb_set(pg_temp.righe(5, 5, 4, 20, 18), '{1,posizione}', '1')) $$,
  '23505', null, 'due squadre nella stessa posizione');
select throws_ok($$ select pg_temp.carica('gennaio', jsonb_set(pg_temp.righe(5, 5, 4, 20, 18), '{1,vinte}', '3')) $$,
  '23514', null, 'vittorie, pareggi e sconfitte devono dare le giornate giocate');
select throws_ok($$ select pg_temp.carica('gennaio', jsonb_set(jsonb_set(pg_temp.righe(5, 5, 4, 20, 18), '{1,giocate}', '13'), '{1,vinte}', '3')) $$,
  'Le squadre non hanno giocato lo stesso numero di giornate');
select throws_ok($$ select pg_temp.carica('gennaio', jsonb_set(jsonb_set(pg_temp.righe(5, 5, 4, 20, 18), '{1,vinte}', '5'), '{1,perse}', '4')) $$,
  'Vittorie, pareggi e sconfitte delle squadre non tornano tra loro');
select throws_ok($$ select pg_temp.carica('giugno', pg_temp.righe(5, 5, 4, 20, 18)) $$,
  'Il campionato non è finito: 14 giornate giocate su 36', 'a giugno una classifica incompleta è bloccata');
select throws_ok($$ select pg_temp.carica('gennaio', pg_temp.righe(20, 10, 10, 50, 40)) $$,
  'Nel file ci sono 40 giornate, ma il campionato ne ha 36');
select is_empty($$ select * from public.caricamenti where file = 'classifica.xlsx' $$, 'dopo un errore non resta niente');

select lives_ok($$ select pg_temp.carica('gennaio', pg_temp.righe(5, 5, 4, 20, 18)) $$, 'a gennaio si carica a campionato in corso');
select throws_ok($$ select pg_temp.carica('gennaio', pg_temp.righe(5, 4, 4, 20, 18)) $$,
  'È più vecchia dell''ultima classifica caricata: Squadra Due ha meno giornate o meno gol', 'meno giornate: bloccata');
select throws_ok($$ select pg_temp.carica('gennaio', pg_temp.righe(6, 5, 4, 19, 18)) $$,
  'È più vecchia dell''ultima classifica caricata: Squadra Uno ha meno giornate o meno gol', 'meno gol: bloccata');
select lives_ok($$ select pg_temp.carica('giugno', pg_temp.righe(16, 10, 10, 50, 40)) $$, 'a giugno si carica a campionato finito');
select results_eq('select momento, posizione, pareggiate, perse, gol from public.classifiche where squadra = pg_temp.sq(''Uno'') order by caricamento',
  $$ values ('gennaio', 1, 5, 4, 20), ('giugno', 1, 10, 10, 50) $$, 'i numeri sono quelli del file');
select pg_temp.entra(2);
select is((select count(*)::int from public.classifiche), 4, 'il Triumvirato la legge');
select pg_temp.entra(3);
select is_empty('select * from public.classifiche', 'gli altri no, finché non è confermata');

select * from finish();
rollback;
