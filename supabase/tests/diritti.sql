begin;
create extension if not exists pgtap with schema extensions;
select plan(60);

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
-- Un diritto: chi lo ha e quanto costa.
create function pg_temp.d(p_tipo text, p_chi text, p_importo int, p_scadenza date, p_altro jsonb default '{}') returns jsonb
language sql as $$ select jsonb_build_array(jsonb_build_object('tipo', p_tipo, 'paga', pg_temp.sq(p_chi), 'importo', p_importo,
  'scadenza', p_scadenza) || p_altro) $$;
-- Marta cede un giocatore a Dario per 9 crediti, in prestito se c'è una data.
create function pg_temp.scrivi(n int, p_prestito date, p_diritti jsonb default '[]', p_a text default 'Due') returns void language sql as $$
  select pg_temp.entra(1);
  select public.trattativa_crea(pg_temp.sq(p_a));
  select public.trattativa_salva(pg_temp.t(), 0, 9, pg_temp.oggi(),
    jsonb_build_array(jsonb_build_object('giocatore', 900000 + n, 'da', pg_temp.sq('Uno'), 'prestito_al', p_prestito)),
    (select coalesce(jsonb_agg(x || jsonb_build_object('giocatore', 900000 + n)), '[]') from jsonb_array_elements(p_diritti) x));
$$;
create function pg_temp.approva() returns void language sql as $$
  select public.trattativa_proponi(pg_temp.t());
  select pg_temp.entra(3);
  select public.trattativa_approva(pg_temp.t(), true);
$$;
-- Come se la trattativa del giocatore fosse cominciata giorni fa.
create function pg_temp.invecchia(n int, giorni int default 10) returns void language sql security definer as $$
  update public.tesseramenti set al = al - giorni where giocatore = 900000 + n and al is not null;
  update public.tesseramenti set dal = dal - giorni where giocatore = 900000 + n and dal is not null and al is null;
  update public.prestiti set dal = dal - giorni where tesseramento in (select id from public.tesseramenti where giocatore = 900000 + n);
  update public.trattative set effetto_il = effetto_il - giorni
    where stato = 'approvata' and id in (select trattativa from public.trattative_giocatori where giocatore = 900000 + n);
$$;
create function pg_temp.diritto(n int, p_tipo text) returns int language sql as $$
  select id from public.diritti where giocatore = 900000 + n and tipo = p_tipo order by id desc limit 1 $$;
create function pg_temp.stato(n int, p_tipo text) returns text language sql as $$
  select stato from public.diritti where giocatore = 900000 + n and tipo = p_tipo order by id desc limit 1 $$;
create function pg_temp.crediti(p text) returns int language sql security definer as $$
  select coalesce(sum(importo), 0)::int from public.movimenti where squadra = pg_temp.sq(p) $$;
create function pg_temp.asta(p_data date) returns void language sql security definer as $$
  update public.stagioni set asta_il = p_data where anno = 2027 $$;
create function pg_temp.terzo() returns void language sql as $$
  select pg_temp.entra(2);
  select public.trattativa_crea(pg_temp.sq('Quattro'));
  select public.trattativa_salva(pg_temp.t(), 0, 30, pg_temp.oggi(),
    jsonb_build_array(jsonb_build_object('giocatore', 900003, 'da', pg_temp.sq('Due'))));
  select public.trattativa_proponi(pg_temp.t()); $$;
create function pg_temp.proposta_da(giorni int) returns void language sql security definer as $$
  update public.trattative set proposta_il = now() - make_interval(days => giorni) where id = pg_temp.t() $$;
create function pg_temp.prestito(n int) returns int language sql as $$
  select max(p.id) from public.prestiti p join public.tesseramenti t on t.id = p.tesseramento where t.giocatore = 900000 + n $$;
grant select on sq to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

set local role anon;
select throws_ok('select * from public.diritti', '42501', null, 'senza accesso i diritti non si leggono');
set local role authenticated;

-- ------------------------------------------------------------ La proposta
select pg_temp.scrivi(1, pg_temp.oggi());
select throws_ok('select public.trattativa_proponi(pg_temp.t())', 'Il prestito di Giocatore 1 finisce prima di cominciare: controlla le date');
select pg_temp.scrivi(1, null, pg_temp.d('riscatto', 'Due', 5, pg_temp.giugno()));
select throws_like('select public.trattativa_proponi(pg_temp.t())', '%la recompra vale per una cessione definitiva%', 'un riscatto vuole un prestito');
select pg_temp.scrivi(1, pg_temp.giugno(), pg_temp.d('riscatto', 'Uno', 5, pg_temp.giugno()));
select throws_like('select public.trattativa_proponi(pg_temp.t())', '%squadra sbagliata', 'il riscatto è di chi riceve');
select pg_temp.scrivi(1, pg_temp.giugno(), pg_temp.d('controriscatto', 'Uno', 5, pg_temp.giugno()));
select throws_like('select public.trattativa_proponi(pg_temp.t())', '%non c''è controriscatto');
select pg_temp.scrivi(1, pg_temp.giugno(), pg_temp.d('proroga', 'Due', 5, pg_temp.giugno(), jsonb_build_object('fino_al', pg_temp.giugno())));
select throws_like('select public.trattativa_proponi(pg_temp.t())', '%la proroga si decide%');
select throws_ok($$ select pg_temp.scrivi(1, pg_temp.giugno(), pg_temp.d('riscatto', 'Due', 5, null)) $$,
  'Una condizione è incompleta: controllala e riprova', 'senza data c''è solo la recompra');

-- ------------------------------- Prestito con riscatto, controriscatto e proroga
select pg_temp.scrivi(1, pg_temp.giugno(), pg_temp.d('riscatto', 'Due', 20, pg_temp.giugno())
  || pg_temp.d('controriscatto', 'Uno', 25, pg_temp.giugno())
  || pg_temp.d('proroga', 'Due', 3, pg_temp.giugno(), jsonb_build_object('fino_al', pg_temp.giugno() + 365)));
select public.trattativa_proponi(pg_temp.t());
select public.trattativa_ritira(pg_temp.t(), true);
select results_eq('select prestito_al from public.trattative_giocatori where trattativa = pg_temp.t()', 'select pg_temp.giugno()', 'modificando si ricopia il prestito');
select is((select count(*)::int from public.condizioni where trattativa = pg_temp.t()), 3, 'e i diritti');
select pg_temp.approva();
select results_eq('select proprietaria, squadra, prezzo, prestito_al from public.rose where giocatore = 900001',
  $$ values (pg_temp.sq('Uno'), pg_temp.sq('Due'), 10, pg_temp.giugno()) $$, 'in prestito: cambia chi lo ha in rosa, non il proprietario');
select is(pg_temp.crediti('Uno'), 9, 'il costo del prestito è registrato');
select pg_temp.entra(1);
select throws_ok($$ select public.diritto_esercita(pg_temp.diritto(1, 'riscatto')) $$, '42501', 'Puoi agire solo per la tua squadra');
select throws_ok($$ select public.diritto_esercita(pg_temp.diritto(1, 'controriscatto')) $$, 'Non si può ancora esercitare', 'prima serve il riscatto');
select pg_temp.entra(2);
select throws_like($$ select public.diritto_esercita(pg_temp.diritto(1, 'riscatto')) $$, '%da domani');
select pg_temp.invecchia(1);
select lives_ok($$ select public.diritto_esercita(pg_temp.diritto(1, 'proroga')) $$, 'la proroga si esercita');
select is((select prestito_al from public.rose where giocatore = 900001), pg_temp.giugno() + 365, 'e allunga il prestito');
select is(pg_temp.crediti('Due'), -12, 'pagando il suo importo');
select lives_ok($$ select public.diritto_esercita(pg_temp.diritto(1, 'riscatto')) $$, 'il riscatto si esercita');
select results_eq('select proprietaria, squadra, prezzo, prestito_al from public.rose where giocatore = 900001',
  $$ values (pg_temp.sq('Due'), pg_temp.sq('Due'), 10, null::date) $$, 'e il giocatore cambia proprietario');
select is(pg_temp.crediti('Due'), -32, 'pagando il riscatto');
select throws_ok($$ select public.diritto_esercita(pg_temp.diritto(1, 'riscatto')) $$, 'È già stato esercitato');
select pg_temp.entra(1);
select lives_ok($$ select public.diritto_esercita(pg_temp.diritto(1, 'controriscatto')) $$, 'chi lo aveva prestato lo riprende');
select results_eq('select proprietaria, squadra from public.rose where giocatore = 900001',
  $$ values (pg_temp.sq('Uno'), pg_temp.sq('Uno')) $$, 'ed è di nuovo suo');
select is(pg_temp.crediti('Uno'), 7, 'pagando il controriscatto');

-- ------------------------------------------------------------------ Recompra
select pg_temp.scrivi(3, null, pg_temp.d('recompra', 'Uno', 15, null));
select pg_temp.approva();
select is((select proprietaria from public.rose where giocatore = 900003), pg_temp.sq('Due'), 'con la recompra la cessione è definitiva');
select is((select entro from public.diritti where giocatore = 900003), null, 'senza la data dell''asta la scadenza non si sa ancora');
select pg_temp.asta(pg_temp.giugno() + 59);
select is((select entro from public.diritti where giocatore = 900003), pg_temp.giugno() + 52, 'poi è 7 giorni prima dell''asta principale');
select pg_temp.invecchia(3);

-- Un terzo ufficializza una trattativa per lo stesso giocatore: 3 giorni per rispondere.
select pg_temp.terzo();
select results_eq('select stato, terzo, terzo_entro from public.diritti where giocatore = 900003',
  $$ values ('aperto', pg_temp.t(), pg_temp.oggi() + 3) $$, 'chi ha la recompra vede la trattativa e il termine');
select pg_temp.entra(3);
select throws_like('select public.trattativa_approva(pg_temp.t(), true)', 'Squadra Uno ha la recompra su Giocatore 3 e può rispondere fino al %', 'fino ad allora non si approva');
select pg_temp.proposta_da(3);
select is(pg_temp.stato(3, 'recompra'), 'aperto', 'il terzo giorno è ancora utile');
select pg_temp.proposta_da(4);
select is(pg_temp.stato(3, 'recompra'), 'sospeso', 'il quarto no');
select pg_temp.entra(1);
select throws_like($$ select public.diritto_esercita(pg_temp.diritto(3, 'recompra')) $$, 'Per la trattativa in corso%');
select pg_temp.entra(2);
select public.trattativa_ritira(pg_temp.t());
select is(pg_temp.stato(3, 'recompra'), 'aperto', 'se la trattativa salta, la recompra torna: era persa solo per quella');
select pg_temp.terzo();
select throws_ok($$ select public.recompra_rinuncia(pg_temp.diritto(3, 'recompra'), pg_temp.t()) $$, '42501', 'Puoi agire solo per la tua squadra');
select pg_temp.entra(1);
select public.recompra_rinuncia(pg_temp.diritto(3, 'recompra'), pg_temp.t());
select pg_temp.entra(3);
savepoint prima;
select lives_ok('select public.trattativa_approva(pg_temp.t(), true)', 'se rinuncia si approva subito');
select is(pg_temp.stato(3, 'recompra'), 'decaduto', 'e la recompra finisce');
rollback to prima;
select pg_temp.entra(2);
select public.trattativa_ritira(pg_temp.t());

-- La scadenza.
select pg_temp.asta(greatest(pg_temp.oggi() + 6, '2027-01-01'));
select is((select stato from public.diritti where giocatore = 900003),
  case when pg_temp.oggi() + 6 >= '2027-01-01' then 'scaduto' else 'aperto' end, 'a 6 giorni dall''asta è scaduta');
select pg_temp.entra(1);
select throws_like($$ select public.diritto_esercita(pg_temp.diritto(3, 'recompra')) $$, 'È scaduto il %', 'e non si esercita più');
select pg_temp.asta(pg_temp.oggi() + 7);
select pg_temp.terzo();
select pg_temp.entra(1);
select lives_ok($$ select public.diritto_esercita(pg_temp.diritto(3, 'recompra')) $$, 'a 7 giorni dall''asta si esercita ancora, anche davanti a un terzo');
select results_eq('select proprietaria, squadra, prezzo from public.rose where giocatore = 900003',
  $$ values (pg_temp.sq('Uno'), pg_temp.sq('Uno'), 10) $$, 'e il giocatore torna indietro');
select is((select sum(importo)::int from public.movimenti where descrizione = 'Giocatore 3, recompra' and squadra = pg_temp.sq('Due')), 15, 'chi lo cede incassa');
select pg_temp.entra(3);
select throws_like('select public.trattativa_approva(pg_temp.t(), true)', '%non è più di%', 'la trattativa del terzo non si può più approvare');
select pg_temp.asta(null);

-- ------------------------------------------------------------------- Obbligo
select pg_temp.scrivi(4, pg_temp.giugno(), pg_temp.d('obbligo', 'Due', 8, pg_temp.oggi()));
select pg_temp.approva();
select pg_temp.invecchia(4);
select pg_temp.entra(4);
select throws_ok($$ select public.diritto_esercita(pg_temp.diritto(4, 'obbligo')) $$, '42501', 'Puoi agire solo per la tua squadra');
select pg_temp.entra(1);
select lives_ok($$ select public.diritto_esercita(pg_temp.diritto(4, 'obbligo')) $$, 'un obbligo arrivato a scadenza lo registra anche chi cede');
select is((select proprietaria from public.rose where giocatore = 900004), pg_temp.sq('Due'), 'e il giocatore passa');

-- ------------------------------------------------------- Prestito interrotto
select pg_temp.scrivi(5, pg_temp.giugno(), pg_temp.d('riscatto', 'Due', 20, pg_temp.giugno()));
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
select is(pg_temp.stato(5, 'riscatto'), 'decaduto', 'e il riscatto non vale più');
select throws_ok('select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi(), 9)', 'Questo prestito non è più in corso');
rollback to intero;
select throws_like('select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi(), null, 900004)', 'Il sostituto deve essere%');
reset role;
update public.giocatori set ruoli = '{E}' where id = 900006;
set local role authenticated;
select throws_like('select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi(), null, 900006)', '%non ha un ruolo in comune%');
select public.prestito_interrompi(pg_temp.prestito(5), pg_temp.oggi(), null, 900007);
select results_eq('select proprietaria, squadra, prestito_al from public.rose where giocatore = 900007',
  $$ values (pg_temp.sq('Uno'), pg_temp.sq('Due'), pg_temp.giugno()) $$, 'il sostituto prende il suo posto fino alla stessa data');
select is_empty($$ select * from public.movimenti where descrizione = 'Giocatore 5, prestito interrotto' $$, 'senza rimborso');

-- --------------------------------------- Riscatto dal 30 giugno: vale dall'asta
select pg_temp.scrivi(2, pg_temp.giugno(), pg_temp.d('riscatto', 'Due', 20, pg_temp.giugno()));
select pg_temp.approva();
reset role;
update public.condizioni set esercitata_il = pg_temp.giugno() where id = pg_temp.diritto(2, 'riscatto');
select interno.diritto_registra(pg_temp.diritto(2, 'riscatto'));
select results_eq('select stato, registrato from public.diritti where giocatore = 900002', $$ values ('esercitato', false) $$, 'senza la data dell''asta aspetta');
update public.prestiti set al = pg_temp.oggi() - 1, dal = pg_temp.oggi() - 9 where tesseramento = (select id from public.tesseramenti where giocatore = 900002);
set local role authenticated;
select pg_temp.scrivi(2, null, '[]', 'Quattro');
select throws_like('select public.trattativa_proponi(pg_temp.t())', '%un riscatto ancora aperto o già esercitato', 'intanto non si vende ad altri');
reset role;
select pg_temp.asta('2027-08-28');
select is((select registrato from public.diritti where giocatore = 900002), false, 'aspetta anche la sua stagione');
update public.stagioni set stato = 'chiusa' where anno = 2026;
update public.stagioni set stato = 'in_corso' where anno = 2027;
select results_eq('select squadra, dal, al from public.tesseramenti where giocatore = 900002 order by id',
  $$ values (pg_temp.sq('Uno'), null::date, '2027-08-28'::date), (pg_temp.sq('Due'), '2027-08-28', null) $$, 'poi vale dall''asta principale');
select results_eq($$ select stagione, data, importo from public.movimenti where descrizione = 'Giocatore 2, riscatto' and importo > 0 $$,
  $$ values (2027, '2027-08-28'::date, 20) $$, 'e i crediti sono della stagione nuova');

select * from finish();
rollback;
