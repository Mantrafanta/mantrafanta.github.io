begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

-- Squadre e persone inventate
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 2) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', pg_temp.sq('Uno'), false, true),
  ('00000000-0000-0000-0000-000000000002', 'Triumviro', pg_temp.sq('Due'), true, false);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.metti(p_voce text, p_chi text[], p_importo int default null, p_motivo text default 'Prova', p_data date default current_date)
returns void language sql as $$
  select public.bonus_inserisci(p_voce, (select array_agg(pg_temp.sq(x)) from unnest(p_chi) x), p_importo, p_data, p_motivo) $$;
create function pg_temp.messi(p_voce text, p_chi text) returns setof int language sql as $$
  select importo from public.movimenti where voce = p_voce and squadra = pg_temp.sq(p_chi) order by id $$;
grant select on sq to authenticated;
grant execute on all functions in schema pg_temp to authenticated;
-- La stagione in corso comincia sempre prima di oggi, qualunque sia il giorno della prova.
set local role authenticated;

select pg_temp.entra(2);
select throws_ok($$ select pg_temp.metti('coppa_vittoria', '{Uno}') $$, '42501', 'Questa operazione spetta all''admin', 'il Triumvirato non inserisce');
select pg_temp.entra(1);
select throws_ok($$ select pg_temp.metti('inventata', '{Uno}') $$, 'Scegli una voce');
select throws_ok($$ select pg_temp.metti('coppa_vittoria', '{Uno}', p_motivo => '  ') $$, 'Scrivi il motivo', 'senza motivazione non si salva');
select throws_ok($$ select pg_temp.metti('coppa_vittoria', '{}') $$, 'Scegli almeno una squadra');
select throws_ok($$ select pg_temp.metti('coppa_vittoria', '{Uno,Due}') $$, 'La Coppa la vince una squadra sola');
select throws_ok($$ select pg_temp.metti('rettifica', '{Uno}', 0) $$, 'Scrivi quanti crediti aggiungere o togliere');
select throws_ok($$ select pg_temp.metti('rettifica', '{Uno}', 5, p_data => current_date + 1) $$,
  'La data deve essere nella stagione 2026/27 e non nel futuro');
select throws_ok($$ select pg_temp.metti('rettifica', '{Uno}', 5, p_data => '2026-06-30') $$,
  'La data deve essere nella stagione 2026/27 e non nel futuro', 'né prima che cominci');

select pg_temp.metti('coppa_fase_finale', '{Uno,Due}');
select results_eq($$ select squadra, importo, causale, descrizione from public.movimenti where voce = 'coppa_fase_finale' order by squadra $$,
  $$ select id, 5, 'coppa', 'Fase finale della Coppa MantraFanta: Prova' from sq order by id $$, 'più squadre insieme, con l''importo del regolamento');
select pg_temp.metti('ulmi_formazione', '{Uno}');
select results_eq($$ select pg_temp.messi('ulmi_formazione', 'Uno') $$, 'values (-10)', 'una multa toglie crediti');
select pg_temp.metti('rettifica', '{Due}', -7);
select results_eq($$ select pg_temp.messi('rettifica', 'Due') $$, 'values (-7)', 'la rettifica ha l''importo scritto');

select pg_temp.metti('uscita_gruppo', '{Uno}');
select pg_temp.metti('uscita_gruppo', '{Uno,Due}');
select results_eq($$ select pg_temp.messi('uscita_gruppo', 'Uno') $$, 'values (-5), (-10)', 'uscire dal gruppo costa il doppio ogni volta');
select results_eq($$ select pg_temp.messi('uscita_gruppo', 'Due') $$, 'values (-5)', 'ognuno ha il suo conto');
select throws_ok($$ select public.movimento_correggi(max(id), ' ') from public.movimenti where voce = 'uscita_gruppo' and squadra = pg_temp.sq('Uno') $$,
  'Scrivi il motivo della correzione');
select lives_ok($$ select public.movimento_correggi(max(id), 'Era un errore') from public.movimenti where voce = 'uscita_gruppo' and squadra = pg_temp.sq('Uno') $$,
  'l''admin corregge anche per la propria squadra');
select pg_temp.metti('uscita_gruppo', '{Uno}');
select results_eq($$ select pg_temp.messi('uscita_gruppo', 'Uno') $$, 'values (-5), (-10), (-10)', 'una multa corretta non conta nel raddoppio');

reset role;
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione)
  values (2026, pg_temp.sq('Uno'), current_date, 'conferma', 'Conferma', -20, 'Dichiarazione 1');
update public.parametri set valore = 0 where stagione = 2026 and chiave = 'ulmi_girone';
set local role authenticated;
select throws_ok($$ select public.movimento_correggi(max(id), 'Prova') from public.movimenti where causale = 'conferma' $$,
  'Fa parte di un''altra operazione: si corregge da lì, oppure con una rettifica');
select throws_ok($$ select pg_temp.metti('ulmi_girone', '{Uno}') $$,
  'Per questa voce il regolamento di oggi prevede 0 crediti: controlla i Parametri');

select * from finish();
rollback;
