begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Persone e squadre inventate. Stagioni lontane, per non dipendere da quelle vere.
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'uno@example.com'), ('00000000-0000-0000-0000-000000000002', 'due@example.com');
insert into public.utenti (id, nome, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true),
  ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false);
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
grant select on sq to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000002", "role": "authenticated"}', true);
select throws_ok($$ select public.parametri_modifica(2027, '{"rosa_min": 24}', '') $$, '42501', 'Questa operazione spetta all''admin', 'il Triumvirato non cambia i parametri');
select throws_ok('select public.stagione_prepara()', '42501', 'Questa operazione spetta all''admin', 'non prepara stagioni');
select throws_ok($$ select public.squadra_rinomina(1, 'X') $$, '42501', 'Questa operazione spetta all''admin', 'non rinomina squadre');
select throws_ok($$ select public.squadra_nome_aggiungi(1, 'X') $$, '42501', 'Questa operazione spetta all''admin', 'non aggiunge nomi');
select throws_ok($$ select public.squadra_nome_togli(1) $$, '42501', 'Questa operazione spetta all''admin', 'e non ne toglie');

select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}', true);
select lives_ok($$ select public.parametri_modifica(2027, '{"rosa_min": 45, "rosa_max": 50}', null) $$,
  'due valori legati si cambiano insieme');
select is((select valore from public.parametri where stagione = 2027 and chiave = 'rosa_min'), 45::numeric, 'e restano salvati');
select is((select valore from public.parametri where stagione = 2026 and chiave = 'rosa_min'), 23::numeric, 'solo in quella stagione');
select throws_ok($$ select public.parametri_modifica(2027, '{"rosa_min": 51}', null) $$,
  '"Giocatori minimi" non può superare "Giocatori massimi"', 'un valore impossibile viene rifiutato');
select throws_ok($$ select public.parametri_modifica(2027, '{"rosa_min": 45.5}', null) $$, '"Giocatori minimi" deve essere un multiplo di 1', 'anche se non è intero');
select throws_ok($$ select public.parametri_modifica(2027, '{"rosa_min": null}', null) $$, 'Manca un valore', 'o se manca');
select throws_ok($$ select public.parametri_modifica(2027, '{"inventato": 1}', null) $$, 'Parametro inesistente: inventato', 'o se il parametro non esiste');
select throws_ok($$ select public.parametri_modifica(2026, '{"bonus_gol": 2}', ' ') $$,
  'La stagione è iniziata: scrivi perché cambi il valore', 'a stagione iniziata serve il motivo');
select lives_ok($$ select public.parametri_modifica(2026, '{"bonus_gol": 2}', 'Deciso in assemblea') $$, 'con il motivo si può');
reset role;
select results_eq($$ select autore, prima->>'valore', dopo->>'valore', motivo from interno.registro order by id desc limit 1 $$,
  $$ values ('00000000-0000-0000-0000-000000000001'::uuid, '1', '2', 'Deciso in assemblea') $$, 'e resta nel registro');

set local role authenticated;
select throws_ok('select public.stagione_prepara()', 'La stagione 2027/28 è già in preparazione', 'si prepara una stagione alla volta');
reset role;
update public.stagioni set stato = 'chiusa' where anno = 2026;
update public.stagioni set stato = 'in_corso' where anno = 2027;
set local role authenticated;
select throws_ok($$ select public.parametri_modifica(2026, '{"bonus_gol": 3}', 'Prova') $$,
  'La stagione 2026 è chiusa: i suoi parametri non si cambiano', 'una stagione chiusa non si tocca');
select is(public.stagione_prepara(), 2028, 'si prepara la stagione dopo');
select is((select valore from public.parametri where stagione = 2028 and chiave = 'rosa_min'), 45::numeric, 'con i valori dell''ultima');

select public.squadra_rinomina(id, 'Nome Nuovo') from sq where nome = 'Squadra Uno';
select is((select string_agg(n.nome, ', ' order by n.nome) from public.squadre_nomi n join sq on sq.id = n.squadra where sq.nome = 'Squadra Uno'),
  'Nome Nuovo, Squadra Uno', 'rinominando, il vecchio nome resta riconosciuto');
select throws_ok($$ select public.squadra_nome_aggiungi(id, 'nome  nuovo') from sq where nome = 'Squadra Due' $$,
  'Questo nome è già riconosciuto come Nome Nuovo', 'un nome vale per una squadra sola');
select lives_ok($$ select public.squadra_nome_aggiungi(id, 'Sq. Due') from sq where nome = 'Squadra Due' $$, 'si aggiunge una variante');
select lives_ok($$ select public.squadra_nome_togli(id) from public.squadre_nomi where nome = 'Sq. Due' $$, 'e si toglie');
select throws_ok($$ select public.squadra_nome_togli(id) from public.squadre_nomi where nome = 'Squadra Due' $$,
  'È il nome attuale della squadra: non si può togliere', 'ma non il nome attuale');

select * from finish();
rollback;
