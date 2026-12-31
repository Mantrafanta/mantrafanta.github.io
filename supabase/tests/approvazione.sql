begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due'), ('Squadra Tre');
create temp table sq as select nome, id from public.squadre where nome like 'Squadra %';
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 4) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', pg_temp.sq('Uno'), true, false),
  ('00000000-0000-0000-0000-000000000002', 'Dario', pg_temp.sq('Due'), true, false),
  ('00000000-0000-0000-0000-000000000003', 'Elio', pg_temp.sq('Tre'), true, false),
  ('00000000-0000-0000-0000-000000000004', 'Admin', null, false, true);
insert into public.giocatori (id, nome, reparto, ruoli)
  select 900000 + n, 'Giocatore ' || n, 'D', '{DC}' from generate_series(1, 5) n;
insert into public.tesseramenti (giocatore, squadra, prezzo) values
  (900001, pg_temp.sq('Uno'), 10), (900002, pg_temp.sq('Due'), 25), (900003, pg_temp.sq('Uno'), 7),
  (900004, pg_temp.sq('Uno'), 9), (900005, pg_temp.sq('Due'), 3);
insert into public.contratti (tesseramento, al) select id, '2090-06-30' from public.tesseramenti where giocatore = 900001;
-- Il primo vale il FVM di giugno: su Leghe è costato 4.
update public.tesseramenti set costo = 4 where giocatore = 900001;
insert into public.sessioni (nome, dal) values ('Prova', current_date - 1);

create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.fra(n int) returns date language sql as $$ select (now() at time zone 'Europe/Rome')::date + n $$;
create function pg_temp.t() returns int language sql security definer as $$ select max(id) from public.trattative $$;
-- Uno propone a Due: cede il primo giocatore, riceve il secondo (se c'è) e paga.
create function pg_temp.proponi(p_cede int, p_riceve int, p_paga int, p_effetto date) returns void language plpgsql as $$
begin
  perform pg_temp.entra(1);
  perform public.trattativa_crea(pg_temp.sq('Due'));
  perform public.trattativa_salva(pg_temp.t(), p_paga, 0, p_effetto, (
    select jsonb_agg(jsonb_build_object('giocatore', g, 'da', pg_temp.sq(s)))
    from (values (p_cede, 'Uno'), (p_riceve, 'Due')) x (g, s) where g is not null));
  perform public.trattativa_proponi(pg_temp.t());
end $$;
create function pg_temp.budget(p_squadra text) returns table (voce text, attuale int, previsto int) language sql as $$
  select voce, attuale, previsto from public.budget where squadra = pg_temp.sq(p_squadra) and voce in ('valore_rosa', 'trattativa') order by 1 $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok('select public.trattativa_approva(1, true)', '42501', null, 'senza accesso non si approva');
set local role authenticated;

-- Chi può decidere
select pg_temp.proponi(900001, 900002, 6, pg_temp.fra(0));
select throws_ok('select public.trattativa_approva(pg_temp.t(), true)',
  'È una trattativa della tua squadra: serve un altro membro del Triumvirato', 'chi propone non si approva da solo');
select pg_temp.entra(2);
select throws_ok('select public.trattativa_approva(pg_temp.t(), true)',
  'È una trattativa della tua squadra: serve un altro membro del Triumvirato', 'nemmeno l''altra squadra');
select throws_ok($$ select public.trattativa_respingi(pg_temp.t(), 'No') $$,
  'È una trattativa della tua squadra: serve un altro membro del Triumvirato', 'e non la respinge');
select pg_temp.entra(4);
select throws_ok('select public.trattativa_approva(pg_temp.t(), true)', '42501', null, 'l''admin fuori dal Triumvirato non approva');
select throws_ok($$ select public.trattativa_correggi_crediti(pg_temp.t(), 1, 0, 'x') $$, '42501', null, 'e non corregge');
select pg_temp.entra(3);
select throws_ok('select public.trattativa_approva(pg_temp.t(), false)', 'Prima va ufficializzata su WhatsApp');
select throws_ok('select public.trattativa_approva(pg_temp.t(), null)', 'Prima va ufficializzata su WhatsApp');
select throws_ok($$ select public.trattativa_correggi_crediti(pg_temp.t(), 1, 0, 'x') $$,
  'Questa trattativa è proposta: ricarica la pagina', 'i crediti si correggono solo dopo l''approvazione');

-- Effetto di oggi
select lives_ok('select public.trattativa_approva(pg_temp.t(), true)', 'un altro membro approva');
select results_eq('select giocatore, proprietaria, prezzo, costo, contratto_al from public.rose where giocatore in (900001, 900002) order by 1',
  $$ values (900001, pg_temp.sq('Due'), 10, 4, null::date), (900002, pg_temp.sq('Uno'), 25, null, null) $$,
  'i giocatori passano con il loro prezzo e il costo, e il contratto decade');
select results_eq('select squadra, importo, descrizione, data from public.movimenti order by importo',
  $$ values (pg_temp.sq('Uno'), -6, 'Giocatore 1, Giocatore 2', pg_temp.fra(0)), (pg_temp.sq('Due'), 6, 'Giocatore 1, Giocatore 2', pg_temp.fra(0)) $$,
  'un movimento per squadra');
select results_eq($$ select * from pg_temp.budget('Uno') $$, $$ values ('trattativa', -6, -6), ('valore_rosa', 41, 41) $$, 'il budget segue');
select results_eq('select p.stato, u.nome from public.trattative_passaggi p join public.utenti u on u.id = p.autore order by p.id',
  $$ values ('proposta', 'Marta'), ('approvata', 'Elio') $$, 'il percorso dice chi ha approvato');
select throws_ok('select public.trattativa_approva(pg_temp.t(), true)', 'Questa trattativa è approvata: ricarica la pagina', 'non si approva due volte');
select pg_temp.entra(1);
select throws_ok('select public.trattativa_ritira(pg_temp.t())', 'Questa trattativa è già stata approvata: non si può più ritirare');

-- Effetto futuro
select pg_temp.proponi(900003, null, 0, pg_temp.fra(10));
select pg_temp.proponi(900003, null, 0, pg_temp.fra(20));
select pg_temp.entra(3);
select lives_ok('select public.trattativa_approva(pg_temp.t() - 1, true)', 'si approva anche con una data futura');
select is((select proprietaria from public.rose where giocatore = 900003), pg_temp.sq('Uno'), 'fino a quel giorno il giocatore resta');
select results_eq($$ select * from pg_temp.budget('Uno') $$, $$ values ('trattativa', -6, -6), ('valore_rosa', 41, 34) $$, 'ma il budget previsto lo sa');
select throws_ok('select public.trattativa_approva(pg_temp.t(), true)',
  'Giocatore 3 non è più di Squadra Uno: toglilo dalla trattativa', 'chi è già promesso non si cede due volte');
select throws_ok($$ select pg_temp.proponi(900003, null, 0, pg_temp.fra(30)) $$,
  'Giocatore 3 non è più di Squadra Uno: toglilo dalla trattativa', 'né si propone di nuovo');
select is_empty($$ select * from public.movimenti where descrizione = 'Giocatore 3' $$, 'uno scambio senza crediti non scrive movimenti');

-- Respingere
select pg_temp.entra(3);
select throws_ok($$ select public.trattativa_respingi(pg_temp.t(), ' ') $$, 'Scrivi il motivo');
select lives_ok($$ select public.trattativa_respingi(pg_temp.t(), ' Giocatore già ceduto ') $$, 'si respinge con un motivo');
select is((select nota from public.trattative_passaggi order by id desc limit 1), 'Giocatore già ceduto', 'che resta nel percorso');

-- Correggere i crediti: la trattativa alla pari di prima
create temp table pari as select pg_temp.t() - 1 as id;
select throws_ok('select public.trattativa_correggi_crediti((select id from pari), 0, 0, ''Prova'')', 'I crediti sono già questi');
select throws_ok('select public.trattativa_correggi_crediti((select id from pari), 0, 12, '''')', 'Scrivi il motivo della correzione');
select throws_ok('select public.trattativa_correggi_crediti((select id from pari), -1, 0, ''Prova'')', 'I crediti sono un numero intero, da zero in su');
select lives_ok('select public.trattativa_correggi_crediti((select id from pari), 0, 12, ''Mancavano'')', 'uno scambio alla pari si corregge');
select results_eq($$ select squadra, importo, data from public.movimenti where descrizione = 'Correzione: Mancavano' order by importo $$,
  $$ values (pg_temp.sq('Due'), -12, pg_temp.fra(10)), (pg_temp.sq('Uno'), 12, pg_temp.fra(10)) $$, 'cambiano entrambi i saldi, alla data di effetto');
select lives_ok('select public.trattativa_correggi_crediti((select id from pari), 0, 5, ''Erano meno'')', 'e si corregge ancora');
select results_eq($$ select squadra, sum(importo)::int from public.movimenti m where operazione = 'Trattativa ' || (select id from pari) group by 1 order by 2 $$,
  $$ values (pg_temp.sq('Due'), -5), (pg_temp.sq('Uno'), 5) $$, 'conta l''ultimo importo');
select pg_temp.entra(2);
select throws_ok('select public.trattativa_correggi_crediti((select id from pari), 0, 1, ''Prova'')',
  'È una trattativa della tua squadra: serve un altro membro del Triumvirato', 'nessuno corregge i propri crediti');

-- Una trattativa di prima dell'app
reset role;
insert into public.trattative (proponente, altra, stato, codice) values (pg_temp.sq('Uno'), pg_temp.sq('Due'), 'approvata', 'X-01');
select throws_ok($$ insert into public.trattative (proponente, altra, stato) values (pg_temp.sq('Uno'), pg_temp.sq('Due'), 'approvata') $$,
  '23514', null, 'solo quelle con un codice possono essere incomplete');
set local role authenticated;
select pg_temp.entra(3);
select public.trattativa_correggi_crediti(pg_temp.t(), 4, 0, 'Dal foglio');
select results_eq($$ select squadra, importo, data from public.movimenti where operazione = 'X-01' order by importo $$,
  $$ values (pg_temp.sq('Uno'), -4, pg_temp.fra(0)), (pg_temp.sq('Due'), 4, pg_temp.fra(0)) $$, 'si corregge oggi, con il suo codice');
reset role;
select is((select sum(importo)::int from public.movimenti), 0, 'tra le due squadre i crediti si pareggiano sempre');

select * from finish();
rollback;
