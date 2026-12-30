begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Stagioni
select results_eq('select nome from public.stagioni order by anno', array['2026/27', '2027/28'], 'le due stagioni');
select throws_ok($$ update public.stagioni set stato = 'in_corso' where anno = 2027 $$, '23505', null,
  'una sola stagione in corso');

-- Parametri
select is_empty(
  $$ select s.anno, d.chiave from public.stagioni s cross join public.parametri_definizioni d
     where not exists (select from public.parametri p where p.stagione = s.anno and p.chiave = d.chiave) $$,
  'ogni stagione ha tutti i parametri');
select is(interno.parametro(2027, 'nba_obiettivo'), 7000::numeric, 'si legge un parametro');
select throws_like($$ select interno.parametro(2027, 'inventato') $$, 'Manca il parametro%',
  'un parametro che manca ferma il calcolo');
select throws_like($$ update public.parametri set valore = 0 where stagione = 2027 and chiave = 'rosa_max' $$,
  '%deve essere tra%', 'un valore fuori dai limiti è rifiutato');
select throws_like($$ update public.parametri set valore = 23.5 where stagione = 2027 and chiave = 'rosa_min' $$,
  '%multiplo%', 'mezzo giocatore è rifiutato');
select lives_ok($$ update public.parametri set valore = 1.5 where stagione = 2027 and chiave = 'fattore_casa_max' $$,
  'il fattore casa va a mezzi punti');
select throws_like($$ update public.parametri set chiave = 'rosa_max' where stagione = 2027 and chiave = 'rosa_min' $$,
  '%solo il valore', 'la chiave non si cambia');

set constraints all immediate;
select throws_like($$ update public.parametri set valore = 41 where stagione = 2027 and chiave = 'rosa_min' $$,
  '"Giocatori minimi" non può superare "Giocatori massimi"', 'rosa minima più alta della massima: rifiutata');
set constraints all deferred;
update public.parametri set valore = 41 where stagione = 2027 and chiave = 'rosa_min';
update public.parametri set valore = 45 where stagione = 2027 and chiave = 'rosa_max';
select lives_ok('set constraints all immediate', 'minimo e massimo si possono cambiare insieme');
select is(interno.parametro(2026, 'rosa_min'), 23::numeric, 'l''altra stagione non cambia');

update public.stagioni set stato = 'chiusa' where anno = 2026;
select throws_like($$ update public.parametri set valore = 24 where stagione = 2026 and chiave = 'rosa_min' $$,
  '%è chiusa%', 'una stagione chiusa non si modifica');
select throws_like($$ delete from public.parametri where stagione = 2026 $$, '%è chiusa%',
  'una stagione chiusa non si svuota');

-- Nomi: esempi inventati, tranne la regola
select is(interno.normalizza('  Àtletico   N''Dòmo F.C. '), 'atletico ndomo fc', 'accenti, apostrofi, punti e spazi');
select is(interno.normalizza('N’Domo'), interno.normalizza('Ndomo'), 'anche l''apostrofo tipografico');

insert into public.squadre (nome) values ('Atletico Prova'), ('Real Esempio');
select is(interno.trova_squadra('ATLETICO PROVA '), (select id from public.squadre where nome = 'Atletico Prova'),
  'una squadra si riconosce anche con maiuscole e spazi finali');
select is(interno.trova_squadra('Sconosciuta'), null, 'un nome sconosciuto non si abbina');

update public.squadre set nome = 'Nuova Prova' where nome = 'Atletico Prova';
select is(interno.trova_squadra('Atletico Prova'), (select id from public.squadre where nome = 'Nuova Prova'),
  'dopo un cambio di nome si riconosce ancora quello vecchio');
select is(interno.trova_squadra('Nuova Prova'), (select id from public.squadre where nome = 'Nuova Prova'),
  'e anche quello nuovo');
select throws_like($$ insert into public.squadre (nome) values ('real esempio.') $$, '%già di un''altra squadra',
  'due squadre non possono avere lo stesso nome');
select throws_like($$ update public.squadre set nome = 'Atletico Prova' where nome = 'Real Esempio' $$,
  '%già di un''altra squadra', 'nemmeno il vecchio nome di un''altra');
select throws_ok($$ insert into public.squadre (nome) values (' . ') $$, '23514', null, 'un nome vuoto è rifiutato');
select throws_ok($$ insert into public.squadre_nomi (squadra, nome)
  select id, 'REAL-ESEMPIO' from public.squadre where nome = 'Nuova Prova' $$, '23505', null,
  'una variante appartiene a una sola squadra');

select * from finish();
rollback;
