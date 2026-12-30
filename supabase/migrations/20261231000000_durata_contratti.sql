-- Durata del contratto, come la chiama la Lega: "2 ANNI" o "3 ANNI".

-- Il valore predefinito vale per i contratti già presenti e per il caricamento iniziale, che non porta la durata.
alter table public.contratti add column anni int not null default 2 check (anni in (2, 3));
comment on column public.contratti.anni is
  'La dicitura del foglio della Lega: a fine stagione un "3 ANNI" diventa "2 ANNI". Non si ricava dalla scadenza';

create or replace view public.rose with (security_invoker = true) as
select
  g.id as giocatore,
  g.nome,
  g.reparto,
  g.ruoli,
  g.serie_a,
  t.squadra as proprietaria,
  coalesce(p.squadra, t.squadra) as squadra,
  t.prezzo,
  p.al as prestito_al,
  c.al as contratto_al,
  f.valore as fvm,
  (g.nato_il + make_interval(years => s.eta))::date > s.asta_il as u21,
  c.anni as contratto_anni
from (select (now() at time zone 'Europe/Rome')::date as giorno) oggi
join public.tesseramenti t
  on oggi.giorno >= coalesce(t.dal, '-infinity') and oggi.giorno < coalesce(t.al, 'infinity')
join public.giocatori g on g.id = t.giocatore
left join public.prestiti p
  on p.tesseramento = t.id and oggi.giorno between coalesce(p.dal, '-infinity') and p.al
left join public.contratti c
  on c.tesseramento = t.id and oggi.giorno between coalesce(c.dal, '-infinity') and c.al
left join lateral (
  select valore from public.fvm where giocatore = g.id order by fotografia desc limit 1
) f on true
left join (
  select st.asta_il, pa.valore::int as eta
  from public.stagioni st
  join public.parametri pa on pa.stagione = st.anno and pa.chiave = 'u21_eta'
  where st.stato = 'in_corso'
) s on true;
comment on column public.rose.contratto_anni is 'Durata del contratto, 2 o 3 anni; vuota se non c''è';
