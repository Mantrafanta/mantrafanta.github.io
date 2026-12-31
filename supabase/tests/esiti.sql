begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- Persone, squadre e giocatori inventati
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due'), ('Squadra Tre'), ('Squadra Quattro');
create temp table sq as select nome, id from public.squadre where nome like 'Squadra %';
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 4) n;
insert into public.utenti (id, nome, squadra, triumvirato, admin) values
  ('00000000-0000-0000-0000-000000000001', 'Marta', pg_temp.sq('Uno'), false, true),
  ('00000000-0000-0000-0000-000000000002', 'Dario', pg_temp.sq('Due'), false, false),
  ('00000000-0000-0000-0000-000000000003', 'Elio', pg_temp.sq('Tre'), true, false),
  ('00000000-0000-0000-0000-000000000004', 'Sara', pg_temp.sq('Quattro'), false, false);
insert into public.giocatori (id, nome, reparto, ruoli)
  select 900000 + n, 'Giocatore ' || n, 'D', case n when 4 then '{E}'::text[] else '{DC}' end from generate_series(1, 9) n;
insert into public.tesseramenti (giocatore, squadra, prezzo) select 900000 + n, pg_temp.sq('Uno'), 10 from generate_series(1, 9) n;
insert into public.sessioni (nome, dal) values ('Prova', current_date - 1);
update public.stagioni set asta_il = '2026-08-28' where anno = 2026;

create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.oggi() returns date language sql as $$ select (now() at time zone 'Europe/Rome')::date $$;
create function pg_temp.giugno() returns date language sql security definer as $$
  select make_date(anno + 1, 6, 30) from public.stagioni where stato = 'in_corso' $$;
create function pg_temp.t() returns int language sql security definer as $$ select max(id) from public.trattative $$;
-- Marta cede un giocatore a Dario per 9 crediti, in prestito se c'è una data.
create function pg_temp.scrivi(n int, p_prestito date, p_effetto date default pg_temp.oggi(), p_condizioni text default null, p_controllo date default null)
returns void language sql as $$
  select pg_temp.entra(1);
  select public.trattativa_crea(pg_temp.sq('Due'));
  select public.trattativa_salva(pg_temp.t(), 0, 9, p_effetto,
    jsonb_build_array(jsonb_build_object('giocatore', 900000 + n, 'da', pg_temp.sq('Uno'), 'prestito_al', p_prestito)),
    p_condizioni, p_controllo) $$;
create function pg_temp.approva() returns void language sql as $$
  select public.trattativa_proponi(pg_temp.t());
  select pg_temp.entra(3);
  select public.trattativa_approva(pg_temp.t(), true) $$;
create function pg_temp.prestito(n int) returns int language sql as $$
  select max(p.id) from public.prestiti p join public.tesseramenti t on t.id = p.tesseramento where t.giocatore = 900000 + n $$;
-- Come se il prestito fosse cominciato giorni fa.
create function pg_temp.invecchia(n int) returns void language sql security definer as $$
  update public.prestiti set dal = dal - 10 where id = pg_temp.prestito(n) $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;
set local role authenticated;

select pg_temp.scrivi(1, null, pg_temp.oggi(), '3 crediti se fa 30 presenze', pg_temp.giugno());
select public.trattativa_proponi(pg_temp.t());
select pg_temp.entra(3);
select throws_ok($$ select public.condizioni_esito(pg_temp.t(), 'Fatte') $$, 'Questa trattativa è proposta: ricarica la pagina', 'prima va approvata');
select public.trattativa_approva(pg_temp.t(), true);
select pg_temp.entra(1);
select throws_ok($$ select public.condizioni_esito(pg_temp.t(), 'Fatte') $$, '42501', 'Questa operazione spetta al Triumvirato');
select pg_temp.entra(3);
select throws_ok($$ select public.condizioni_esito(pg_temp.t(), ' ') $$, 'Scrivi che cosa è successo');
select throws_like($$ select public.condizioni_esito(pg_temp.t(), 'Fatte', pg_temp.sq('Due')) $$, 'Indica quanti crediti%', 'chi paga senza importo');
select throws_like($$ select public.condizioni_esito(pg_temp.t(), 'Fatte', null, 3) $$, 'Indica quanti crediti%', 'importo senza chi paga');
select throws_like($$ select public.condizioni_esito(pg_temp.t(), 'Fatte', pg_temp.sq('Due'), -3) $$, 'Indica quanti crediti%', 'importo negativo');
select throws_like($$ select public.condizioni_esito(pg_temp.t(), 'Fatte', pg_temp.sq('Tre'), 3) $$, 'Indica quanti crediti%', 'paga una delle due squadre');
select throws_ok($$ select public.condizioni_esito(pg_temp.t(), 'Fatte', null, null, pg_temp.oggi()) $$, 'Il prossimo controllo deve essere nel futuro');

create temp table prima as select count(*)::int as n from public.movimenti;
select lives_ok($$ select public.condizioni_esito(pg_temp.t(), 'Ancora 12 presenze', null, null, pg_temp.oggi() + 30) $$, 'si può rimandare');
select results_eq('select condizioni_chiuse, controllo_il from public.trattative where id = pg_temp.t()', $$ values (false, pg_temp.oggi() + 30) $$, 'cambia solo il giorno di controllo');
select is((select count(*)::int from public.movimenti), (select n from prima), 'senza crediti');
select lives_ok($$ select public.condizioni_esito(pg_temp.t(), ' 30 presenze raggiunte ', pg_temp.sq('Due'), 3) $$, 'e chiudere');
select is((select condizioni_chiuse from public.trattative where id = pg_temp.t()), true, 'non c''è più niente da controllare');
select is((select count(*)::int from public.movimenti), (select n from prima), 'i crediti non si spostano ancora');
select is((select da_pagare from public.trattative where id = pg_temp.t()), true, 'la trattativa è da pagare');
create function pg_temp.avvisi() returns setof text language sql as $$
  select x->>'titolo' from jsonb_array_elements(public.avvisi_leggi()) x where x->>'titolo' like '%pagament%' or x->>'titolo' like 'Devi%' $$;
select is((select pg_temp.avvisi()), 'Un pagamento da registrare', 'il Triumvirato lo sa');
select pg_temp.entra(2);
select is((select pg_temp.avvisi()), 'Devi pagare 3 cr', 'chi paga lo sa');
select throws_ok($$ select public.condizioni_pagata((select max(id) from public.trattative_esiti)) $$, '42501', 'Questa operazione spetta al Triumvirato');
select pg_temp.entra(1);
select is((select pg_temp.avvisi()), 'Devi ricevere 3 cr', 'e chi riceve anche');
select pg_temp.entra(3);
select lives_ok($$ select public.condizioni_esito(pg_temp.t(), 'Erano 31', pg_temp.sq('Due'), 4, null, true) $$, 'un esito non pagato si corregge');
select results_eq('select importo, sostituito from public.trattative_esiti where importo is not null order by id', 'values (3, true), (4, false)', 'e il nuovo prende il suo posto');
select throws_like($$ select public.condizioni_pagata((select min(id) from public.trattative_esiti where importo = 3)) $$, 'Questi crediti non sono da pagare%', 'quello sostituito non si paga più');
select lives_ok($$ select public.condizioni_pagata((select max(id) from public.trattative_esiti)) $$, 'passati su Leghe, si segnano come pagati');
select results_eq($$ select squadra, importo, data, operazione = 'Trattativa ' || pg_temp.t() from public.movimenti where descrizione = 'Erano 31' order by importo $$,
  $$ values (pg_temp.sq('Due'), -4, pg_temp.oggi(), true), (pg_temp.sq('Uno'), 4, pg_temp.oggi(), true) $$, 'e nascono i due movimenti');
select is((select da_pagare from public.trattative where id = pg_temp.t()), false, 'non c''è più niente da pagare');
select throws_like($$ select public.condizioni_pagata((select max(id) from public.trattative_esiti)) $$, 'Questi crediti non sono da pagare%', 'non si paga due volte');
select lives_ok($$ select public.condizioni_esito(pg_temp.t(), 'Erano 29', pg_temp.sq('Uno'), 4, null, true) $$, 'dopo il pagamento la correzione si aggiunge');
select is((select da_pagare from public.trattative where id = pg_temp.t()), true, 'e anche lei va pagata');
select is((select count(*)::int from public.trattative_esiti where trattativa = pg_temp.t()), 4, 'restano tutti gli esiti');
select throws_ok($$ insert into public.trattative_esiti (trattativa, testo, autore) values (pg_temp.t(), 'x', auth.uid()) $$, '42501', null, 'si scrive solo con la funzione');
select pg_temp.scrivi(2, null);
select pg_temp.approva();
select throws_ok($$ select public.condizioni_esito(pg_temp.t(), 'Fatte') $$, 'Questa trattativa non ha condizioni');
reset role;
set local role anon;
select throws_ok('select * from public.trattative_esiti', '42501', null, 'senza accesso gli esiti non si leggono');

select * from finish();
rollback;
