-- Acquisti e prezzi dal file delle rose (attività 4.4). Riservato all'admin, tutto o niente.
-- Il file non sovrascrive le rose: chi cambia squadra o esce passa da trattative e svincoli.
-- Il prezzo entra nel valore della rosa; i crediti spesi li conta il budget (attività 5.1).
--
-- p_acquisti: [{"giocatore", "squadra", "prezzo"}], dal giorno p_data.
-- p_prezzi: [{"giocatore", "squadra", "prima", "prezzo"}], con il prezzo che l'admin ha visto nell'anteprima.
create function public.rose_importa(
  p_file text, p_impronta text, p_data date, p_acquisti jsonb, p_prezzi jsonb
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_id int;
  r record;
begin
  perform accesso.richiedi_admin();
  if coalesce(jsonb_array_length(p_acquisti), 0) + coalesce(jsonb_array_length(p_prezzi), 0) = 0 then
    raise exception 'Non c''è niente da salvare';
  end if;
  if jsonb_array_length(p_acquisti) > 0 and p_data is null then
    raise exception 'Manca la data degli acquisti';
  end if;
  if p_data > (now() at time zone 'Europe/Rome')::date then
    raise exception 'La data degli acquisti non può essere nel futuro';
  end if;
  lock table public.tesseramenti in share row exclusive mode;

  insert into public.caricamenti (tipo, file, impronta, autore)
    values ('rose', btrim(p_file), p_impronta, (select auth.uid())) returning id into v_id;
  perform set_config('interno.motivo', 'Caricamento ' || v_id, true);

  for r in
    select x.*, g.nome from jsonb_to_recordset(p_acquisti) as x (giocatore int, squadra int, prezzo int)
    left join public.giocatori g on g.id = x.giocatore
  loop
    if r.nome is null then
      raise exception 'Il giocatore con id % non è nell''app: carica prima la lista calciatori', r.giocatore;
    end if;
    -- Chi è di una squadra non si compra. Vale anche per un passaggio già fissato o finito dopo quella data.
    if exists (select from public.tesseramenti where giocatore = r.giocatore and (al is null or al > p_data)) then
      raise exception '% in quella data è già di una squadra', r.nome;
    end if;
    insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (r.giocatore, r.squadra, r.prezzo, p_data);
  end loop;

  for r in
    select x.*, g.nome from jsonb_to_recordset(p_prezzi) as x (giocatore int, squadra int, prima int, prezzo int)
    left join public.giocatori g on g.id = x.giocatore
  loop
    update public.tesseramenti set prezzo = r.prezzo
    where giocatore = r.giocatore and squadra = r.squadra and prezzo = r.prima and al is null;
    if not found then
      raise exception 'Il prezzo di % è cambiato nel frattempo: carica di nuovo il file',
        coalesce(r.nome, 'un giocatore');
    end if;
  end loop;
  return v_id;
end $$;
grant execute on function public.rose_importa(text, text, date, jsonb, jsonb) to authenticated;
