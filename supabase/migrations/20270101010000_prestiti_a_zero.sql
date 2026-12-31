-- Chi è in prestito vale solo per la proprietaria: per chi lo riceve conta zero (Gabriele, 31 dicembre 2026). Il valore
-- della rosa e l'NBA facevano già così; il simulatore e la dichiarazione invece mostravano il suo prezzo.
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
    select t.giocatore, t.id, case when p.squadra = p_squadra then 0 else t.prezzo end as prezzo, c.anni, e.estivo, (g.nato_il + make_interval(years => v_eta))::date > p_asta as u21,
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
