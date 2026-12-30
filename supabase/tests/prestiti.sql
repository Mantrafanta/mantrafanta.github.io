begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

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

-- ------------------------------------------------ Condizioni a testo libero
select pg_temp.scrivi(1, null, pg_temp.oggi(), '  ', null);
select is((select condizioni from public.trattative where id = pg_temp.t()), null, 'una casella vuota non è una condizione');
select pg_temp.scrivi(1, null, pg_temp.oggi(), ' 3 crediti se fa 30 presenze ', null);
select is((select condizioni from public.trattative where id = pg_temp.t()), '3 crediti se fa 30 presenze', 'il testo resta com''è, senza spazi intorno');
select throws_ok('select public.trattativa_proponi(pg_temp.t())', 'Manca il giorno in cui controllare le condizioni');
select pg_temp.scrivi(1, null, pg_temp.oggi() + 5, 'Un credito a presenza', pg_temp.oggi() + 4);
select throws_ok('select public.trattativa_proponi(pg_temp.t())', 'Le condizioni si controllano dopo la data di effetto');

-- ---------------------------------------------------------------- Prestito
select pg_temp.scrivi(1, pg_temp.oggi());
select throws_ok('select public.trattativa_proponi(pg_temp.t())', 'Il prestito di Giocatore 1 finisce prima di cominciare: controlla le date');
select pg_temp.scrivi(1, pg_temp.giugno(), pg_temp.oggi(), 'Riscatto a 20 crediti', pg_temp.giugno());
select public.trattativa_proponi(pg_temp.t());
select public.trattativa_ritira(pg_temp.t(), true);
select results_eq('select condizioni, controllo_il, prestito_al from public.trattative t join public.trattative_giocatori g on g.trattativa = t.id where t.id = pg_temp.t()',
  $$ values ('Riscatto a 20 crediti', pg_temp.giugno(), pg_temp.giugno()) $$, 'modificando una proposta si ricopiano condizioni e prestito');
select pg_temp.approva();
select results_eq('select proprietaria, squadra, prezzo, prestito_al from public.rose where giocatore = 900001',
  $$ values (pg_temp.sq('Uno'), pg_temp.sq('Due'), 10, pg_temp.giugno()) $$, 'in prestito: cambia chi lo ha in rosa, non il proprietario');
select results_eq($$ select importo from public.movimenti where squadra = pg_temp.sq('Uno') $$, 'values (9)', 'il costo del prestito è registrato');

-- ---------------------------------- Chi lo ha in prestito lo compra o lo tiene
select pg_temp.scrivi(1, null);
select throws_like('select public.trattativa_proponi(pg_temp.t())', '%è in prestito fino al%', 'non il giorno stesso in cui comincia');
select pg_temp.invecchia(1);
select pg_temp.scrivi(1, pg_temp.giugno() + 365);
select throws_like('select public.trattativa_proponi(pg_temp.t())', '%è in prestito fino al%', 'un altro prestito comincia dopo questo');
select pg_temp.scrivi(1, pg_temp.giugno() + 365, pg_temp.giugno() + 1);
savepoint proroga;
select lives_ok('select pg_temp.approva()', 'e così si proroga');
rollback to proroga;
select pg_temp.entra(1);
select public.trattativa_crea(pg_temp.sq('Quattro'));
select public.trattativa_salva(pg_temp.t(), 0, 9, pg_temp.oggi(), jsonb_build_array(jsonb_build_object('giocatore', 900001, 'da', pg_temp.sq('Uno'))));
select throws_like('select public.trattativa_proponi(pg_temp.t())', '%è in prestito fino al%', 'a un''altra squadra si cede quando torna');
select pg_temp.scrivi(1, null);
select lives_ok('select pg_temp.approva()', 'chi lo ha in prestito può riscattarlo prima della fine');
select results_eq('select proprietaria, squadra, prezzo, prestito_al from public.rose where giocatore = 900001',
  $$ values (pg_temp.sq('Due'), pg_temp.sq('Due'), 10, null::date) $$, 'e diventa suo');
select is((select al from public.prestiti where trattativa is not null), pg_temp.oggi() - 1, 'il prestito finisce il giorno prima');

-- ------------------------------------------------------- Prestito interrotto
select pg_temp.scrivi(5, pg_temp.giugno());
select pg_temp.approva();
select pg_temp.invecchia(5);
select pg_temp.entra(1);
select throws_ok('select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi(), 9)', '42501', 'Questa operazione spetta al Triumvirato');
select pg_temp.entra(3);
select throws_like('select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi() + 1, 9)', 'La data deve essere%');
select throws_like('select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi())', 'Indica il costo%');
savepoint intero;
select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi(), 9);
select results_eq($$ select squadra, importo from public.movimenti where descrizione = 'Giocatore 5, prestito interrotto' order by importo $$,
  $$ values (pg_temp.sq('Uno'), -5), (pg_temp.sq('Due'), 5) $$, 'torna il 50% del costo, per eccesso');
select throws_ok('select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi(), 9)', 'Questo prestito non è più in corso');
rollback to intero;
select throws_like('select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi(), null, 900001)', 'Il sostituto deve essere%');
reset role;
update public.giocatori set ruoli = '{E}' where id = 900006;
set local role authenticated;
select throws_like('select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi(), null, 900006)', '%non ha un ruolo in comune%');
select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi(), null, 900007);
select results_eq('select proprietaria, squadra, prestito_al from public.rose where giocatore = 900007',
  $$ values (pg_temp.sq('Uno'), pg_temp.sq('Due'), pg_temp.giugno()) $$, 'il sostituto prende il suo posto fino alla stessa data');
select is_empty($$ select * from public.movimenti where descrizione = 'Giocatore 5, prestito interrotto' $$, 'senza rimborso');

select * from finish();
rollback;
