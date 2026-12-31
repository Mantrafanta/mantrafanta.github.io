-- Un "2 ANNI" dura due stagioni intere e un "3 ANNI" tre (Gabriele, 31 dicembre 2026): dopo l'asta 2027 scadono il 30 giugno
-- 2029 e il 30 giugno 2030. Prima duravano una stagione in meno. I contratti già registrati non cambiano scadenza.

-- La dicitura è 2 o 3: un "3 ANNI" diventa "2 ANNI" dopo la prima stagione, un "2 ANNI" resta tale fino alla scadenza.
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
  case when c.al is not null then greatest((extract(year from c.al) - extract(year from oggi.giorno - interval '6 months'))::int, 2) end as contratto_anni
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
  'La dicitura della Lega, 2 o 3 anni: 3 solo se dopo questa stagione ne restano altre due. Vuota se non è sotto contratto';

-- Gli slot usano la stessa dicitura.
create or replace function interno.candidati_al(p_squadra int, p_stagione int, p_asta date) returns table (
  giocatore int, tesseramento int, prezzo int, contratto_anni int, estivo boolean, u21 boolean,
  conferma int, conferma_no text, fvm_giugno int, fvm_agosto int
)
language plpgsql stable set search_path = '' as $$
declare
  v_eta int := interno.parametro(p_stagione, 'u21_eta');
  v_percento numeric := interno.parametro(p_stagione, 'conferma_percento');
begin
  return query
  select x.giocatore, x.id, x.prezzo, x.anni, x.estivo, x.u21,
    case when x.no is null then ceil(x.prezzo * v_percento / 100)::int end, x.no, x.giugno, x.agosto
  from (
    select t.giocatore, t.id, t.prezzo, c.anni, e.estivo, (g.nato_il + make_interval(years => v_eta))::date > p_asta as u21,
      case
        when c.anni is not null then 'È sotto contratto'
        when p.squadra = p_squadra then 'È in prestito'
        when e.estivo then 'È un acquisto estivo'
        when exists (select from public.contratti k where k.tesseramento = t.id) then 'Il suo contratto è scaduto'
        else (select 'Già confermato nel ' || min(d.stagione)
          from public.dichiarazioni d join public.dichiarazioni_giocatori y on y.dichiarazione = d.id
          where y.tesseramento = t.id and y.come = 'conferma' and d.stato = 'approvata' and d.stagione < p_stagione)
      end as no,
      (select f.valore from public.fvm f join public.fotografie h on h.data = f.fotografia
        where f.giocatore = t.giocatore and h.momento = 'giugno' and extract(year from h.data) = p_stagione) as giugno,
      (select f.valore from public.fvm f join public.fotografie h on h.data = f.fotografia
        where f.giocatore = t.giocatore and h.momento = 'agosto' and extract(year from h.data) = p_stagione) as agosto
    from public.tesseramenti t
    join public.giocatori g on g.id = t.giocatore
    left join public.prestiti p on p.tesseramento = t.id and p_asta between coalesce(p.dal, '-infinity') and p.al
    left join lateral (
      select greatest(extract(year from k.al)::int - p_stagione, 2) as anni from public.contratti k
      where k.tesseramento = t.id and t.squadra = p_squadra and p_asta between coalesce(k.dal, '-infinity') and k.al
    ) c on true
    cross join lateral (
      select c.anni is null and (coalesce(p.squadra = p_squadra, false) or coalesce(t.dal >= make_date(p_stagione, 7, 1), false)) as estivo
    ) e
    where p_asta >= coalesce(t.dal, '-infinity') and p_asta < coalesce(t.al, 'infinity')
      -- Chi è prestato ad altri sta nella loro rosa: qui conta solo se ha un contratto.
      and (coalesce(p.squadra, t.squadra) = p_squadra or t.squadra = p_squadra and c.anni is not null)
  ) x;
end $$;

create or replace function interno.controlla_contratto(d public.dichiarazioni, p_tesseramento int) returns void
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
    select greatest(extract(year from c.al)::int - d.stagione, 2) as anni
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

-- La scadenza di un contratto nuovo.
create or replace function interno.approva_contratto(d public.dichiarazioni) returns void
language plpgsql set search_path = '' as $$
declare v_tesseramento int := (select tesseramento from public.dichiarazioni_giocatori where dichiarazione = d.id);
begin
  -- Le altre richieste in attesa non contano: si controllano quando tocca a loro.
  d.decisa_da := auth.uid();
  perform interno.controlla_contratto(d, v_tesseramento);
  insert into public.contratti (tesseramento, dal, al)
    values (v_tesseramento, (now() at time zone 'Europe/Rome')::date, make_date(d.stagione + d.anni, 6, 30));
end $$;

-- Che cosa succede a fine stagione.
create or replace function interno.fase_effetti(p_stagione int, p_fase text) returns jsonb
language sql stable set search_path = '' as $$
  with x (ordine, titolo, testo) as (
    select 1, 'Comincia la stagione ' || (p_stagione + 1) || '/' || right((p_stagione + 2)::text, 2),
      'I dati di quella che finisce restano da leggere e non si cambiano più'
      where p_fase = 'giugno'
    union all
    select 2, 'Prestiti che finiscono', string_agg(g.nome, ', ' order by g.nome)
      from public.prestiti p join public.tesseramenti t on t.id = p.tesseramento join public.giocatori g on g.id = t.giocatore
      where p_fase = 'giugno' and p.al = make_date(p_stagione + 1, 6, 30) having count(*) > 0
    union all
    select 3, 'Contratti che scadono', string_agg(g.nome, ', ' order by g.nome)
      from public.contratti c join public.tesseramenti t on t.id = c.tesseramento join public.giocatori g on g.id = t.giocatore
      where p_fase = 'giugno' and c.al = make_date(p_stagione + 1, 6, 30) and coalesce(t.al, 'infinity') > c.al having count(*) > 0
    union all
    select 4, 'Contratti che passano a 2 ANNI', string_agg(g.nome, ', ' order by g.nome)
      from public.contratti c join public.tesseramenti t on t.id = c.tesseramento join public.giocatori g on g.id = t.giocatore
      where p_fase = 'giugno' and c.al = make_date(p_stagione + 3, 6, 30) and t.al is null having count(*) > 0
    union all
    select 5, 'Clausole rescissorie', 'Decadono tutte' where p_fase = 'giugno'
    union all
    select 6, 'Trattative che valgono dall''asta', string_agg(g.nome, ', ' order by g.nome)
      from public.trattative t join public.trattative_giocatori y on y.trattativa = t.id join public.giocatori g on g.id = y.giocatore
      where p_fase = 'prima_asta' and t.stato = 'approvata' and t.effetto_il = (select asta_il from public.stagioni where anno = p_stagione)
      having count(*) > 0
  )
  select coalesce(jsonb_agg(jsonb_build_object('titolo', titolo, 'testo', testo) order by ordine), '[]') from x
$$;
