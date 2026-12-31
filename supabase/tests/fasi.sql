begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

-- Squadre, persone e giocatori inventati. Si comincia a gennaio 2027.
create or replace function interno.oggi() returns date language sql stable as $$ select date '2027-01-03' $$;
insert into public.squadre (nome) values ('Squadra Uno'), ('Squadra Due');
create temp table sq as select nome, id from public.squadre where nome in ('Squadra Uno', 'Squadra Due');
create function pg_temp.sq(p text) returns int language sql as $$ select id from sq where nome = 'Squadra ' || p $$;
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || n)::uuid, 'utente' || n || '@example.com' from generate_series(1, 4) n;
insert into public.utenti (id, nome, triumvirato, admin, sospeso) values
  ('00000000-0000-0000-0000-000000000001', 'Admin', false, true, false), ('00000000-0000-0000-0000-000000000002', 'Triumviro', true, false, false),
  ('00000000-0000-0000-0000-000000000003', 'Uno', false, false, false), ('00000000-0000-0000-0000-000000000004', 'Sospeso', false, false, true);
create function pg_temp.entra(n int) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.voce(p text) returns jsonb language sql as $$
  select v from jsonb_array_elements(public.stagione_leggi()->'voci') v where v->>'voce' = p $$;
grant select on sq to authenticated;
grant execute on all functions in schema pg_temp to authenticated;

select results_eq('select fase from interno.fasi_elenco(2026) order by ordine', $$ values ('luglio'), ('prima_asta'), ('asta'), ('dopo_asta'),
  ('dicembre'), ('gennaio'), ('febbraio'), ('giugno') $$, 'otto fasi, come nelle specifiche');
select lives_ok($$ select f.fase, interno.fase_effetti(2026, f.fase) from interno.fasi_elenco(2026) f, interno.fase_voci(2026, f.fase) $$,
  'ogni fase ha le sue voci');
select is_empty($$ select voce from interno.fasi_elenco(2026) f, interno.fase_voci(2026, f.fase) where fatto is null $$, 'ogni voce è fatta o no');

select pg_temp.entra(4);
set local role authenticated;
select throws_ok('select public.stagione_leggi()', '42501', null, 'chi è sospeso non vede niente');
select pg_temp.entra(3);
select is(public.stagione_leggi()->>'attuale', 'dicembre', 'le fasi di prima dell''app sono già chiuse');
select is(public.stagione_leggi()->'voci', 'null'::jsonb, 'un presidente vede la fase ma non chi manca');
select throws_ok('select public.fase_chiudi(2026, ''dicembre'')', '42501', null, 'e non la chiude');
select throws_ok('select public.fase_eccezione(2026, ''dicembre'', ''gol_gennaio'', ''Prova'')', '42501', null);
select throws_ok('select public.fase_riapri(''Prova'')', '42501', null);
select pg_temp.entra(1);
select is(pg_temp.voce('gol_gennaio')->>'fatto', 'false', 'l''admin vede le voci');
select throws_ok('select public.fase_chiudi(2026, ''dicembre'')', '42501', null, 'ma le fasi le chiude il Triumvirato');

select pg_temp.entra(2);
select throws_ok('select public.fase_riapri(''Prova'')', 'Non c''è nessuna fase da riaprire', 'le fasi di prima dell''app non si riaprono');
select throws_ok('select public.fase_chiudi(2026, ''dicembre'')',
  'Mancano ancora: Sessione di mercato invernale, File della classifica, Gol della prima parte confermati', 'non si chiude con voci aperte');
select throws_ok('select public.fase_chiudi(2026, ''giugno'')', 'La fase è cambiata: ricarica la pagina', 'né si salta avanti');
reset role;
insert into public.sessioni (nome, dal, al) values ('Prova inverno', '2026-12-22', '2027-02-04');
insert into public.dati_leghe (stagione, momento, squadra, gol, a_mano, data, autore)
  select 2026, 'gennaio', id, 20, true, '2027-01-02', '00000000-0000-0000-0000-000000000001' from public.squadre;
set local role authenticated;
select lives_ok('select public.fase_chiudi(2026, ''dicembre'')', 'con tutto a posto si chiude');
select is(public.stagione_leggi()->>'attuale', 'gennaio');
select throws_ok('select public.fase_riapri('' '')', 'Scrivi il motivo');
select lives_ok('select public.fase_riapri(''Chiusa per sbaglio'')');
select is(public.stagione_leggi()->>'attuale', 'dicembre', 'riaperta');
select public.fase_chiudi(2026, 'dicembre');

-- Eccezioni.
select throws_ok('select public.fase_eccezione(2026, ''gennaio'', ''trattative'', ''Prova'')', '"Nessuna trattativa in attesa" è già a posto');
select throws_ok('select public.fase_eccezione(2026, ''gennaio'', ''nba'', ''Prova'')', 'Questa voce non c''è: ricarica la pagina');
select lives_ok('select public.fase_eccezione(2026, ''gennaio'', ''aste_paganti'', ''Già pagate sul foglio'')');
select is(pg_temp.voce('aste_paganti')->>'eccezione', 'Già pagate sul foglio', 'il motivo si legge');
select is(pg_temp.voce('aste_paganti')->>'fatto', 'true');
select lives_ok('select public.fase_eccezione(2026, ''gennaio'', ''aste_paganti'', null)');
select is(pg_temp.voce('aste_paganti')->>'fatto', 'false', 'senza motivo si toglie');
select public.fase_eccezione(2026, 'gennaio', 'aste_paganti', 'Già pagate sul foglio');
select public.fase_chiudi(2026, 'gennaio');

-- Dopo il mercato di gennaio: i file contano solo se caricati a mercato finito, e le rose vuote sono fuori limite.
select is(pg_temp.voce('mercato_chiuso')->>'fatto', 'false', 'il mercato è ancora aperto');
select matches(pg_temp.voce('limiti')->>'nota', 'Squadra Uno: 0 giocatori, il minimo è 23. 0 portieri, il minimo è 2');
select matches(pg_temp.voce('clausole')->>'nota', '^0 squadre su \d+\. Mancano: .*Squadra Uno');

-- Fine stagione.
reset role;
insert into public.fasi (stagione, fase, autore) values (2026, 'febbraio', '00000000-0000-0000-0000-000000000002');
insert into public.giocatori (id, nome, reparto, ruoli) values (900001, 'Rossi', 'A', '{PC}'), (900002, 'Verdi', 'A', '{PC}'), (900003, 'Neri', 'A', '{PC}');
insert into public.tesseramenti (giocatore, squadra, prezzo) select id, pg_temp.sq('Uno'), 10 from public.giocatori where id between 900001 and 900003;
insert into public.contratti (tesseramento, al) select id, case giocatore when 900001 then date '2027-06-30' else date '2029-06-30' end
  from public.tesseramenti where giocatore in (900001, 900002);
insert into public.prestiti (tesseramento, squadra, al) select id, pg_temp.sq('Due'), '2027-06-30' from public.tesseramenti where giocatore = 900003;
create or replace function interno.oggi() returns date language sql stable as $$ select date '2027-06-29' $$;
set local role authenticated;
select results_eq($$ select e->>'titolo', e->>'testo' from jsonb_array_elements(public.stagione_leggi()->'effetti') e offset 1 $$,
  $$ values ('Prestiti che finiscono', 'Neri'), ('Contratti che scadono', 'Rossi'), ('Contratti che passano a 2 ANNI', 'Verdi'),
    ('Clausole rescissorie', 'Decadono tutte') $$, 'si vede prima che cosa succede');
select throws_ok('select public.fase_eccezione(2026, ''giugno'', ''nba'', ''Prova'')', '"NBA confermato" serve davvero: senza non si può andare avanti');
select public.fase_eccezione(2026, 'giugno', 'coppe', 'Prova');
reset role;
insert into public.dati_leghe (stagione, momento, squadra, gol, posizione, pareggiate, perse, gettoni, a_mano, data, autore)
  select 2026, 'giugno', id, 40, row_number() over (order by id), 1, 1, 0, true, '2027-06-08', '00000000-0000-0000-0000-000000000001' from public.squadre;
insert into public.fotografie (data, momento) values ('2027-06-09', 'giugno');
insert into public.crediti_leghe (stagione, momento, squadra, crediti, letti_il, autore)
  select 2026, 'giugno', id, 0, '2027-06-10', '00000000-0000-0000-0000-000000000001' from public.squadre;
insert into public.nba (stagione, squadra, posizione, valore_rosa, crediti, base, quota, autore)
  select 2026, id, 1, 700, 0, 0, 0, '00000000-0000-0000-0000-000000000002' from public.squadre;
set local role authenticated;
select throws_ok('select public.fase_chiudi(2026, ''giugno'')',
  'La stagione nuova comincia il 1° luglio: fino ad allora prestiti e contratti di questa valgono ancora');
reset role;
create or replace function interno.oggi() returns date language sql stable as $$ select date '2027-07-01' $$;
set local role authenticated;
select lives_ok('select public.fase_chiudi(2026, ''giugno'')');
select is((public.stagione_leggi()->>'nome') || ' ' || (public.stagione_leggi()->>'attuale'), '2027/28 luglio', 'comincia la stagione nuova');
select results_eq('select stato from public.stagioni where anno in (2026, 2027) order by anno', $$ values ('chiusa'), ('in_corso') $$);
select lives_ok('select public.fase_riapri(''Mancava una multa'')', 'finché non c''è niente di nuovo si torna indietro');
select is(public.stagione_leggi()->>'stagione', '2026');
select public.fase_chiudi(2026, 'giugno');
reset role;
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, creato_il)
  values (2027, pg_temp.sq('Uno'), '2027-07-02', 'rettifica', 'Prova', 1, now() + interval '1 day');
set local role authenticated;
select throws_ok('select public.fase_riapri(''Prova'')', 'Nella stagione nuova ci sono già crediti, pagamenti o file: non si può più tornare indietro');

select * from finish();
rollback;
