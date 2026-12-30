-- Annullamento di un caricamento (attività 4.6). Riservato all'admin, tutto o niente.
-- Le righe da riportare indietro sono nel registro, con l'istante del caricamento. Anche l'annullamento
-- resta nel registro.

alter table public.caricamenti
  add column annullato_il timestamptz,
  add column annullato_da uuid references public.utenti,
  add check ((annullato_il is null) = (annullato_da is null));
create index caricamenti_annullato_da on public.caricamenti (annullato_da);

create function public.caricamento_annulla(p_caricamento int) returns void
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
  lock table public.giocatori, public.fotografie, public.fvm, public.tesseramenti, public.classifiche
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
grant execute on function public.caricamento_annulla(int) to authenticated;
