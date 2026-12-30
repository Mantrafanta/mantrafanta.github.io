-- La durata dei contratti avanza da sola a fine stagione e i contratti nuovi si dichiarano dopo l'asta (attività 6.5,
-- regolamento 12.3).

-- "3 ANNI" e "2 ANNI" si ricavano dalla scadenza: il 1° luglio un "3 ANNI" diventa "2 ANNI", un "2 ANNI" è già scaduto.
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
  (extract(year from c.al) - extract(year from oggi.giorno - interval '6 months'))::int + 1 as contratto_anni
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
comment on column public.rose.contratto_anni is
  'La dicitura della Lega, 2 o 3 anni: cala di uno il 1° luglio. Vuota se non è sotto contratto';
alter table public.contratti drop column anni;

alter table public.dichiarazioni
  add column anni int,
  add constraint dichiarazioni_anni check ((tipo = 'contratto') = (anni is not null) and anni in (2, 3));
comment on column public.dichiarazioni.anni is 'Durata chiesta per un contratto nuovo: "2 ANNI" o "3 ANNI"';

create function interno.contratti_aperti() returns int
language sql stable set search_path = '' as $$
  select min(anno) from public.stagioni
  where stato <> 'chiusa' and (now() at time zone 'Europe/Rome')::date between asta_il and contratti_al
$$;
comment on function interno.contratti_aperti is 'La stagione per cui si possono dichiarare contratti nuovi; vuoto se è chiusa';

-- Contano i contratti già validi e, quando si chiede, anche quelli che aspettano il Triumvirato.
create function interno.controlla_contratto(d public.dichiarazioni, p_tesseramento int) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  t public.tesseramenti;
  v_nome text;
  v_problema text;
begin
  select * into t from public.tesseramenti where id = p_tesseramento;
  select nome into v_nome from public.giocatori where id = t.giocatore;
  if t.squadra is distinct from d.squadra or v_oggi < t.dal or t.al is not null then
    raise exception '% non è di questa squadra, o sta per lasciarla', v_nome;
  elsif exists (select from public.contratti where tesseramento = t.id and al >= v_oggi) then
    raise exception '% è già sotto contratto', v_nome;
  elsif exists (select from public.contratti where tesseramento = t.id) then
    raise exception 'Il contratto di % è scaduto: può averne un altro solo dopo un nuovo acquisto', v_nome;
  end if;
  select interno.problema_slot(d.stagione, d.squadra, count(*) filter (where x.anni >= 3)::int, count(*) filter (where x.anni < 3)::int, 0, 0, 0)
    into v_problema
  from (
    select extract(year from c.al)::int - d.stagione + 1 as anni
      from public.contratti c join public.tesseramenti y on y.id = c.tesseramento
      where y.squadra = d.squadra and v_oggi < coalesce(y.al, 'infinity') and v_oggi between coalesce(c.dal, '-infinity') and c.al
    union all
    select p.anni from public.dichiarazioni p
      where p.tipo = 'contratto' and p.squadra = d.squadra and p.stato = 'inviata' and p.stagione = d.stagione
        and (d.decisa_da is null or p.id = d.id)
  ) x;
  if v_problema is not null then
    raise exception 'Fuori limite: %', v_problema;
  end if;
end $$;

create function public.contratto_richiedi(p_giocatore int, p_anni int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_mia int := accesso.squadra();
  v_stagione int := interno.contratti_aperti();
  v_tesseramento int;
  d public.dichiarazioni;
begin
  perform accesso.richiedi_squadra(v_mia);
  if v_stagione is null then
    raise exception 'I contratti nuovi si dichiarano dopo l''asta, fino al giorno deciso dal Triumvirato';
  end if;
  if p_anni is null or p_anni not in (2, 3) then
    raise exception 'Un contratto dura 2 o 3 anni';
  end if;
  -- Una richiesta alla volta per squadra: così due richieste insieme non superano i limiti.
  perform 1 from public.squadre where id = v_mia for update;
  select id into v_tesseramento from public.tesseramenti where giocatore = p_giocatore and squadra = v_mia and al is null;
  if not found then
    raise exception 'Questo giocatore non è della tua squadra';
  end if;
  if exists (select from public.dichiarazioni x join public.dichiarazioni_giocatori y on y.dichiarazione = x.id
      where x.tipo = 'contratto' and x.stato = 'inviata' and y.tesseramento = v_tesseramento) then
    raise exception 'C''è già una richiesta di contratto per questo giocatore';
  end if;
  insert into public.dichiarazioni (tipo, anni, squadra, stagione, autore, stato, inviata_il)
    values ('contratto', p_anni, v_mia, v_stagione, (select auth.uid()), 'inviata', now()) returning * into d;
  insert into public.dichiarazioni_giocatori (dichiarazione, giocatore, tesseramento, come)
    values (d.id, p_giocatore, v_tesseramento, 'contratto');
  perform interno.controlla_contratto(d, v_tesseramento);
  return d.id;
end $$;
grant execute on function public.contratto_richiedi(int, int) to authenticated;

create function interno.approva_contratto(d public.dichiarazioni) returns void
language plpgsql set search_path = '' as $$
declare v_tesseramento int := (select tesseramento from public.dichiarazioni_giocatori where dichiarazione = d.id);
begin
  -- Le altre richieste in attesa non contano: si controllano quando tocca a loro.
  d.decisa_da := auth.uid();
  perform interno.controlla_contratto(d, v_tesseramento);
  insert into public.contratti (tesseramento, dal, al)
    values (v_tesseramento, (now() at time zone 'Europe/Rome')::date, make_date(d.stagione + d.anni - 1, 6, 30));
end $$;

create or replace function public.dichiarazione_approva(p_dichiarazione int) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.dichiarazioni := interno.dichiarazione_da_decidere(p_dichiarazione, 'inviata');
begin
  lock table public.tesseramenti, public.prestiti, public.contratti in share row exclusive mode;
  perform set_config('interno.motivo', 'Dichiarazione ' || d.id, true);
  case d.tipo
    when 'estiva' then perform interno.approva_estiva(d);
    when 'svincolo' then perform interno.approva_svincolo(d);
    when 'contratto' then perform interno.approva_contratto(d);
  end case;
  update public.dichiarazioni set stato = 'approvata', decisa_da = (select auth.uid()), decisa_il = now() where id = d.id;
end $$;
