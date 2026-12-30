-- Le rose di oggi, una riga per giocatore (attività 3.4).
-- La vista usa i permessi di chi legge: chi non ha un accesso attivo non vede niente.

create view public.rose with (security_invoker = true) as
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
  (g.nato_il + make_interval(years => s.eta))::date > s.asta_il as u21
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
comment on column public.rose.proprietaria is 'La squadra a cui appartiene: il prezzo conta nel suo valore';
comment on column public.rose.squadra is 'La squadra che lo ha in rosa: diversa dalla proprietaria se è in prestito';
comment on column public.rose.fvm is 'L''ultimo FVM di Lega salvato';
comment on column public.rose.u21 is 'Vuoto se manca la data di nascita o la data dell''asta';

grant select on public.rose to authenticated;
