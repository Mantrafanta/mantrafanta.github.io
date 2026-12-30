-- Budget attuale e previsto (attività 5.1), con le voci del punto 5.2 delle specifiche.
-- Budget = valore della rosa + somma dei movimenti in crediti. Chi si compra passa da una parte all'altra:
-- il prezzo entra nel valore della rosa ed esce dai crediti, quindi un acquisto non cambia il budget.

create view public.budget with (security_invoker = true) as
with oggi as (
  select anno as stagione, (now() at time zone 'Europe/Rome')::date as giorno
  from public.stagioni where stato = 'in_corso'
)
select t.squadra, 'valore_rosa' as voce,
  coalesce(sum(t.prezzo) filter (
    where o.giorno >= coalesce(t.dal, '-infinity') and o.giorno < coalesce(t.al, 'infinity')), 0)::int as attuale,
  coalesce(sum(t.prezzo) filter (where t.al is null), 0)::int as previsto
from public.tesseramenti t cross join oggi o
group by t.squadra
union all
select m.squadra, m.causale,
  coalesce(sum(m.importo) filter (where m.data <= o.giorno), 0)::int,
  sum(m.importo)::int
from public.movimenti m join oggi o on o.stagione = m.stagione
group by m.squadra, m.causale;
comment on view public.budget is 'Una riga per squadra e voce: il budget è la somma delle voci';
comment on column public.budget.attuale is 'Ciò che conta oggi';
comment on column public.budget.previsto is 'Compreso ciò che è già registrato con una data futura';
grant select on public.budget to authenticated;

alter table public.movimenti add column caricamento int references public.caricamenti;
comment on column public.movimenti.caricamento is 'Il file da cui arriva: annullandolo, il movimento si annulla';
create index movimenti_caricamento on public.movimenti (caricamento);

-- Come prima, con in più i crediti spesi negli acquisti.
create or replace function public.rose_importa(
  p_file text, p_impronta text, p_data date, p_acquisti jsonb, p_prezzi jsonb,
  p_prestiti jsonb default '[]'
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
  v_id int;
  v_tesseramento int;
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
    insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (r.giocatore, r.squadra, r.prezzo, p_data)
      returning id into v_tesseramento;
    if r.prezzo > 0 then
      insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, caricamento, autore)
      values (v_stagione, r.squadra, p_data, 'asta', r.nome, -r.prezzo, 'Acquisto ' || v_tesseramento, v_id, (select auth.uid()));
    end if;
  end loop;

  for r in
    select x.*, g.nome from jsonb_to_recordset(p_prezzi) as x (giocatore int, squadra int, prima int, prezzo int)
    left join public.giocatori g on g.id = x.giocatore
  loop
    update public.tesseramenti set prezzo = r.prezzo
    where giocatore = r.giocatore and squadra = r.squadra and prezzo = r.prima and al is null
    returning id into v_tesseramento;
    if not found then
      raise exception 'Il prezzo di % è cambiato nel frattempo: carica di nuovo il file',
        coalesce(r.nome, 'un giocatore');
    end if;
    -- Solo per gli acquisti pagati nell'app: gli altri sono già compresi nei crediti di partenza.
    insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, caricamento, autore)
    select stagione, squadra, data, 'asta', r.nome || ', prezzo corretto', r.prima - r.prezzo, operazione, v_id, (select auth.uid())
    from public.movimenti
    where operazione = 'Acquisto ' || v_tesseramento and corregge is null and r.prima <> r.prezzo
    order by id limit 1;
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

-- Come prima, con in più i crediti.
create or replace function public.caricamento_annulla(p_caricamento int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.caricamenti;
  v_attese int;
  v_fatte int := 0;
  v_movimento bigint;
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
  where quando = c.creato_il and motivo = 'Caricamento ' || c.id and tabella not in ('caricamenti', 'movimenti');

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

  -- I crediti non si cancellano: tornano con un movimento contrario. Chi è già stato corretto a mano resta così.
  for v_movimento in
    select id from public.movimenti m where caricamento = c.id
      and not exists (select from public.movimenti where corregge = m.id)
  loop
    perform interno.annulla_movimento(v_movimento, 'caricamento annullato');
  end loop;

  update public.caricamenti set annullato_il = now(), annullato_da = (select auth.uid()) where id = c.id;
end $$;

-- Gli acquisti già caricati dall'app, che non avevano ancora scritto i crediti spesi.
insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, caricamento, autore)
select s.anno, t.squadra, t.dal, 'asta', g.nome, -t.prezzo, 'Acquisto ' || t.id, c.id, c.autore
from public.caricamenti c
join interno.registro r on r.motivo = 'Caricamento ' || c.id and r.tabella = 'tesseramenti' and r.azione = 'insert'
join public.tesseramenti t on t.id = (r.dopo->>'id')::int
join public.giocatori g on g.id = t.giocatore
join public.stagioni s on s.stato = 'in_corso'
where c.tipo = 'rose' and c.annullato_il is null and t.prezzo > 0;
