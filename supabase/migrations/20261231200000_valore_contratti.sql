-- Il valore di chi è sotto contratto (regola della Lega, 31 dicembre 2026): ogni 1° giugno diventa il FVM di giugno, ma non
-- nell'anno in cui il contratto scade. Quel valore resta fino alla scadenza: ad agosto non cambia.

-- Come prima, ma chi è in scadenza resta al suo prezzo, anche se è U21.
create or replace function interno.valori_giugno(p_stagione int, p_giorno date) returns table (
  squadra int, giocatore int, nome text, valore int, come text, manca_fvm boolean
)
language sql stable set search_path = '' as $$
  select t.squadra, g.id, g.nome, case when x.come = 'prezzo' then t.prezzo else coalesce(f.valore, t.prezzo) end, x.come,
    x.come <> 'prezzo' and f.valore is null
  from public.tesseramenti t
  join public.giocatori g on g.id = t.giocatore
  left join lateral (
    select k.al from public.contratti k where k.tesseramento = t.id
      and least(p_giorno, make_date(p_stagione + 1, 6, 30)) between coalesce(k.dal, '-infinity') and k.al
    order by k.al desc limit 1
  ) c on true
  cross join lateral (
    select case
      when c.al is not null then case when c.al > make_date(p_stagione + 1, 6, 30) then 'contratto' else 'prezzo' end
      when (g.nato_il + make_interval(years => interno.parametro(p_stagione, 'u21_eta')::int))::date
        > coalesce((select asta_il from public.stagioni where anno = p_stagione + 1), make_date(p_stagione + 1, 8, 31)) then 'u21'
      else 'prezzo'
    end as come
  ) x
  left join public.fvm f on f.giocatore = g.id
    and f.fotografia = (select data from public.fotografie where momento = 'giugno' and extract(year from data) = p_stagione + 1)
  where p_giorno >= coalesce(t.dal, '-infinity') and p_giorno < coalesce(t.al, 'infinity')
$$;

-- Come prima, e con il FVM di giugno aggiorna anche il prezzo di contratti e U21: da lì lo leggono il valore della rosa,
-- le trattative, il simulatore e l'NBA.
create or replace function public.lista_importa(
  p_file text, p_impronta text, p_giocatori jsonb, p_momento text default null, p_data date default null
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_id int;
  v_percento numeric;
  v_doppio text;
  v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
  v_id_lista int[] := array(select (e->>'id')::int from jsonb_array_elements(p_giocatori) e);
begin
  perform accesso.richiedi_admin();
  if coalesce(jsonb_array_length(p_giocatori), 0) = 0 then
    raise exception 'La lista è vuota';
  end if;
  if (p_momento is null) <> (p_data is null) then
    raise exception 'Per salvare il FVM servono il momento e la data';
  end if;
  if p_data > interno.oggi() then
    raise exception 'La data del FVM non può essere nel futuro';
  end if;
  -- Qualche giorno di margine: la data esatta la decide la Lega.
  if p_momento = 'giugno' and extract(month from p_data) not in (6, 7)
    or p_momento = 'agosto' and extract(month from p_data) not in (8, 9) then
    raise exception 'La data non corrisponde al FVM di %', p_momento;
  end if;
  select max(e->>'nome') into v_doppio from jsonb_array_elements(p_giocatori) e
    group by e->>'id' having count(*) > 1 limit 1;
  if found then
    raise exception 'Nella lista % compare due volte', v_doppio;
  end if;
  lock table public.giocatori, public.fotografie, public.tesseramenti in share row exclusive mode;

  insert into public.caricamenti (tipo, file, impronta, autore)
    values ('lista', btrim(p_file), p_impronta, (select auth.uid())) returning id into v_id;
  perform set_config('interno.motivo', 'Caricamento ' || v_id, true);

  insert into public.giocatori (id, nome, reparto, ruoli, serie_a)
  select id, nome, reparto, ruoli, serie_a
  from jsonb_to_recordset(p_giocatori) as x (id int, nome text, reparto text, ruoli text[], serie_a text)
  on conflict (id) do update set nome = excluded.nome, reparto = excluded.reparto,
    ruoli = excluded.ruoli, serie_a = excluded.serie_a
  where (giocatori.nome, giocatori.reparto, giocatori.ruoli, giocatori.serie_a)
    is distinct from (excluded.nome, excluded.reparto, excluded.ruoli, excluded.serie_a);

  -- Chi non è più nella lista resta, anche in rosa, ma senza squadra di Serie A.
  update public.giocatori g set serie_a = null
  where g.serie_a is not null and g.id <> all (v_id_lista);

  if p_momento is not null then
    if exists (select from public.fotografie where data = p_data
      or (momento = p_momento and extract(year from data) = extract(year from p_data))) then
      raise exception 'Il FVM di % % è già salvato, e non si cambia', p_momento, extract(year from p_data);
    end if;
    select valore into strict v_percento from public.parametri p
      join public.stagioni s on s.anno = p.stagione and s.stato = 'in_corso' where p.chiave = 'fvm_percento';
    insert into public.fotografie (data, momento) values (p_data, p_momento);
    insert into public.fvm (fotografia, giocatore, valore)
    select p_data, id, ceil(fvm * v_percento / 100)
    from jsonb_to_recordset(p_giocatori) as x (id int, fvm int)
    where fvm is not null;
    -- Il valore cambia una volta l'anno, qui, e poi resta. Annullando il caricamento torna quello di prima.
    -- Chi è già ceduto con una data futura porta con sé il valore nuovo.
    if p_momento = 'giugno' then
      update public.tesseramenti t set prezzo = v.valore
      from interno.valori_giugno(v_stagione, p_data) v
      join public.tesseramenti o on o.giocatore = v.giocatore
        and p_data >= coalesce(o.dal, '-infinity') and p_data < coalesce(o.al, 'infinity')
      where v.come <> 'prezzo' and not v.manca_fvm and t.prezzo <> v.valore
        and (t.id = o.id or t.giocatore = o.giocatore and t.dal >= o.al and t.prezzo = o.prezzo);
    end if;
  end if;
  return v_id;
end $$;
