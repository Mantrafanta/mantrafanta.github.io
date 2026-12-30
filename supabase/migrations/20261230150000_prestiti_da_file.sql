-- Prestiti dal file delle rose, chiesti da Gabriele. Riservato all'admin.
-- Nel file chi è in due squadre è di chi lo ha pagato e gioca dove costa 0: l'app lo propone, l'admin conferma.
-- I prestiti inseriti a mano, i costi e i riscatti arrivano con le trattative (attività 5.8).

-- Come prima, con in più i prestiti. Chi chiama ancora la versione senza prestiti continua a funzionare.
-- Un file uguale alle rose si può confermare: dice a quando sono aggiornate.
-- p_prestiti: [{"giocatore", "squadra", "dal", "al"}], dove "squadra" è quella che lo riceve.
drop function public.rose_importa(text, text, date, jsonb, jsonb);
create function public.rose_importa(
  p_file text, p_impronta text, p_data date, p_acquisti jsonb, p_prezzi jsonb,
  p_prestiti jsonb default '[]'
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_id int;
  r record;
begin
  perform accesso.richiedi_admin();
  if jsonb_array_length(p_acquisti) > 0 and p_data is null then
    raise exception 'Manca la data degli acquisti';
  end if;
  if p_data > v_oggi then
    raise exception 'La data degli acquisti non può essere nel futuro';
  end if;
  lock table public.tesseramenti, public.prestiti in share row exclusive mode;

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

  for r in
    select x.*, coalesce(g.nome, 'un giocatore') as nome, t.id as tesseramento, t.dal as acquisto
    from jsonb_to_recordset(p_prestiti) as x (giocatore int, squadra int, dal date, al date)
    left join public.giocatori g on g.id = x.giocatore
    left join public.tesseramenti t on t.giocatore = x.giocatore and t.al is null
  loop
    if r.tesseramento is null then
      raise exception 'Il prestito di % non si può registrare: non è di nessuna squadra', r.nome;
    end if;
    if r.dal is null or r.al is null then
      raise exception 'Mancano le date del prestito di %', r.nome;
    end if;
    if r.dal > v_oggi then
      raise exception 'Il prestito di % non può iniziare nel futuro', r.nome;
    end if;
    if r.al < v_oggi then
      raise exception 'Il prestito di % è già finito: controlla la data', r.nome;
    end if;
    if r.dal < r.acquisto then
      raise exception 'Il prestito di % non può iniziare prima del suo acquisto', r.nome;
    end if;
    begin
      insert into public.prestiti (tesseramento, squadra, dal, al) values (r.tesseramento, r.squadra, r.dal, r.al);
    exception when exclusion_violation then
      raise exception '% in quelle date è già in prestito', r.nome;
    end;
  end loop;
  return v_id;
end $$;
grant execute on function public.rose_importa(text, text, date, jsonb, jsonb, jsonb) to authenticated;

-- Come prima, con in più i prestiti.
create or replace function public.caricamento_annulla(p_caricamento int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.caricamenti;
  v_attese int;
  v_fatte int := 0;
  n int;
begin
  perform accesso.richiedi_admin();
  lock table public.caricamenti in share row exclusive mode;
  select * into c from public.caricamenti where id = p_caricamento;
  if not found then
    raise exception 'Caricamento inesistente';
  end if;
  if c.annullato_il is not null then
    raise exception 'Questo caricamento è già stato annullato';
  end if;
  if exists (select from public.caricamenti where tipo = c.tipo and id > c.id and annullato_il is null) then
    raise exception 'Si annulla solo l''ultimo caricamento di questo tipo: comincia da quello più recente';
  end if;
  lock table public.giocatori, public.fotografie, public.fvm, public.tesseramenti, public.prestiti, public.classifiche
    in share row exclusive mode;
  perform set_config('interno.motivo', 'Annullamento del caricamento ' || c.id, true);

  select count(*) into v_attese from interno.registro
  where quando = c.creato_il and motivo = 'Caricamento ' || c.id and tabella <> 'caricamenti';

  -- Ogni riga si tocca solo se è ancora come l'aveva lasciata il caricamento. Prima chi dipende dagli altri.
  begin
    delete from public.classifiche t using interno.registro r
    where r.quando = c.creato_il and r.motivo = 'Caricamento ' || c.id and r.tabella = 'classifiche' and r.azione = 'insert'
      and t.caricamento = (r.dopo->>'caricamento')::int and t.squadra = (r.dopo->>'squadra')::int and to_jsonb(t) @> r.dopo;
    get diagnostics n = row_count; v_fatte := v_fatte + n;

    delete from public.fvm t using interno.registro r
    where r.quando = c.creato_il and r.motivo = 'Caricamento ' || c.id and r.tabella = 'fvm' and r.azione = 'insert'
      and t.fotografia = (r.dopo->>'fotografia')::date and t.giocatore = (r.dopo->>'giocatore')::int and to_jsonb(t) @> r.dopo;
    get diagnostics n = row_count; v_fatte := v_fatte + n;

    delete from public.fotografie t using interno.registro r
    where r.quando = c.creato_il and r.motivo = 'Caricamento ' || c.id and r.tabella = 'fotografie' and r.azione = 'insert'
      and t.data = (r.dopo->>'data')::date and to_jsonb(t) @> r.dopo;
    get diagnostics n = row_count; v_fatte := v_fatte + n;

    delete from public.prestiti t using interno.registro r
    where r.quando = c.creato_il and r.motivo = 'Caricamento ' || c.id and r.tabella = 'prestiti' and r.azione = 'insert'
      and t.id = (r.dopo->>'id')::int and to_jsonb(t) @> r.dopo;
    get diagnostics n = row_count; v_fatte := v_fatte + n;

    delete from public.tesseramenti t using interno.registro r
    where r.quando = c.creato_il and r.motivo = 'Caricamento ' || c.id and r.tabella = 'tesseramenti' and r.azione = 'insert'
      and t.id = (r.dopo->>'id')::int and to_jsonb(t) @> r.dopo;
    get diagnostics n = row_count; v_fatte := v_fatte + n;

    update public.tesseramenti t set prezzo = (r.prima->>'prezzo')::int from interno.registro r
    where r.quando = c.creato_il and r.motivo = 'Caricamento ' || c.id and r.tabella = 'tesseramenti' and r.azione = 'update'
      and t.id = (r.dopo->>'id')::int and to_jsonb(t) @> r.dopo;
    get diagnostics n = row_count; v_fatte := v_fatte + n;

    delete from public.giocatori t using interno.registro r
    where r.quando = c.creato_il and r.motivo = 'Caricamento ' || c.id and r.tabella = 'giocatori' and r.azione = 'insert'
      and t.id = (r.dopo->>'id')::int and to_jsonb(t) @> r.dopo;
    get diagnostics n = row_count; v_fatte := v_fatte + n;

    update public.giocatori t set nome = p.nome, reparto = p.reparto, ruoli = p.ruoli, serie_a = p.serie_a
    from interno.registro r, jsonb_populate_record(null::public.giocatori, r.prima) p
    where r.quando = c.creato_il and r.motivo = 'Caricamento ' || c.id and r.tabella = 'giocatori' and r.azione = 'update'
      and t.id = p.id and to_jsonb(t) @> r.dopo;
    get diagnostics n = row_count; v_fatte := v_fatte + n;
  exception when foreign_key_violation then
    raise exception 'Non si può più annullare: qualcosa registrato dopo dipende da questi dati';
  end;
  if v_fatte <> v_attese then
    raise exception 'Non si può più annullare: alcuni di questi dati sono cambiati dopo il caricamento';
  end if;

  update public.caricamenti set annullato_il = now(), annullato_da = (select auth.uid()) where id = c.id;
end $$;

-- I caricamenti li vede solo l'admin; questa data tutti gli utenti attivi.
create function public.rose_aggiornate_il() returns date
language sql stable security definer set search_path = '' as $$
  select (max(creato_il) at time zone 'Europe/Rome')::date from public.caricamenti
  where tipo = 'rose' and annullato_il is null and (select accesso.attivo())
$$;
comment on function public.rose_aggiornate_il is 'Giorno dell''ultimo file delle rose confermato; vuoto se non ce ne sono';
grant execute on function public.rose_aggiornate_il() to authenticated;
