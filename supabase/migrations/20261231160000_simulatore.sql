-- Simulatore (attività 8.6, specifiche 4.6): legge e basta, le scelte restano sul dispositivo di chi prova.

-- Come prima, ma il giorno dell'asta lo dice chi chiede: il simulatore serve anche prima che sia fissato.
create function interno.candidati_al(p_squadra int, p_stagione int, p_asta date) returns table (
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
      select extract(year from k.al)::int - p_stagione + 1 as anni from public.contratti k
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

create or replace function interno.candidati(p_squadra int, p_stagione int) returns table (
  giocatore int, tesseramento int, prezzo int, contratto_anni int, estivo boolean, u21 boolean,
  conferma int, conferma_no text, fvm_giugno int, fvm_agosto int
)
language plpgsql stable set search_path = '' as $$
declare v_asta date := (select asta_il from public.stagioni where anno = p_stagione);
begin
  if v_asta is null then
    raise exception 'Il Triumvirato non ha ancora fissato la data dell''asta';
  end if;
  return query select * from interno.candidati_al(p_squadra, p_stagione, v_asta);
end $$;

-- La propria squadra alla prossima asta. Senza una data si conta il 31 agosto.
create function public.simulatore_leggi() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_mia int := accesso.squadra();
  s record;
begin
  if not accesso.attivo() or v_mia is null then
    raise exception 'Il simulatore serve ai presidenti di una squadra' using errcode = '42501';
  end if;
  select g.anno, g.nome, coalesce(g.asta_il, make_date(g.anno, 8, 31)) as asta, g.asta_il is not null as fissata into s
    from public.stagioni g where g.stato <> 'chiusa' and coalesce(g.asta_il, make_date(g.anno, 8, 31)) >= interno.oggi() order by g.anno limit 1;
  if not found then
    raise exception 'La stagione nuova non è ancora preparata: ci pensa l''admin, in Parametri';
  end if;
  return jsonb_build_object('stagione', s.anno, 'nome', s.nome, 'asta', s.asta, 'fissata', s.fissata, 'candidati', (
    select coalesce(jsonb_agg(to_jsonb(c) - 'tesseramento' || jsonb_build_object('nome', g.nome, 'ruoli', g.ruoli, 'serie_a', g.serie_a,
        -- Un contratto con la stessa squadra si può avere una volta sola.
        'contratto_no', c.contratto_anni is null and (t.squadra <> v_mia or exists (select from public.contratti k where k.tesseramento = t.id)))
      order by c.prezzo desc, g.nome), '[]')
    from interno.candidati_al(v_mia, s.anno, s.asta) c join public.giocatori g on g.id = c.giocatore join public.tesseramenti t on t.id = c.tesseramento));
end $$;
grant execute on function public.simulatore_leggi() to authenticated;
