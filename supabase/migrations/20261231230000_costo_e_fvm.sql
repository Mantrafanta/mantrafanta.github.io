-- Il costo di Leghe e il FVM di giugno stanno insieme (regola della Lega, 31 dicembre 2026). Per chi prende il FVM, "prezzo" è il
-- valore in rosa e "costo" quello che risulta su Leghe, dove il FVM non viene mai scritto.
alter table public.tesseramenti add column costo int check (costo >= 0);
comment on column public.tesseramenti.prezzo is 'Quanto vale in rosa: il costo su Leghe o, per chi lo ha preso, il FVM di giugno';
comment on column public.tesseramenti.costo is 'Il costo su Leghe di chi vale il FVM di giugno; vuoto se il prezzo è già il costo';

-- I contratti di oggi valgono già il FVM di giugno 2026, e su Leghe risulta lo stesso numero.
update public.tesseramenti t set costo = prezzo
where al is null and exists (select from public.contratti c where c.tesseramento = t.id
  and date '2026-12-31' between coalesce(c.dal, '-infinity') and c.al);

-- Come prima, con il costo.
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
  case when c.al is not null then greatest((extract(year from c.al) - extract(year from oggi.giorno - interval '6 months'))::int, 2) end as contratto_anni,
  t.costo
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
comment on column public.rose.costo is 'Il costo su Leghe di chi vale il FVM di giugno; vuoto se il prezzo è già il costo';

-- Come prima, e a giugno mette da parte il costo di chi prende il FVM.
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
      update public.tesseramenti t set prezzo = v.valore, costo = coalesce(t.costo, t.prezzo)
      from interno.valori_giugno(v_stagione, p_data) v
      join public.tesseramenti o on o.giocatore = v.giocatore
        and p_data >= coalesce(o.dal, '-infinity') and p_data < coalesce(o.al, 'infinity')
      where v.come <> 'prezzo' and not v.manca_fvm and (t.costo is null or t.prezzo <> v.valore)
        and (t.id = o.id or t.giocatore = o.giocatore and t.dal >= o.al and t.prezzo = o.prezzo);
    end if;
  end if;
  return v_id;
end $$;

-- Come prima, ma a chi vale il FVM di giugno il file cambia solo il costo.
create or replace function public.rose_importa(
  p_file text, p_impronta text, p_data date, p_acquisti jsonb, p_prezzi jsonb,
  p_prestiti jsonb default '[]', p_uscite jsonb default '[]'
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
  v_id int;
  v_tesseramento int;
  v_giorno date;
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

  -- Prima chi esce, così un giocatore svincolato e ricomprato da un'altra squadra può rientrare con gli acquisti.
  for r in
    select x.*, coalesce(g.nome, 'un giocatore') as nome,
      exists (select from jsonb_to_recordset(p_acquisti) as a (giocatore int) where a.giocatore = x.giocatore) as ricomprato
    from jsonb_to_recordset(p_uscite) as x (giocatore int, squadra int)
    left join public.giocatori g on g.id = x.giocatore
  loop
    v_giorno := case when r.ricomprato then p_data else v_oggi end;
    select id into v_tesseramento from public.tesseramenti
      where giocatore = r.giocatore and squadra = r.squadra and al is null and coalesce(dal, '-infinity') <= v_giorno;
    if not found then
      raise exception '% in quella data non è di questa squadra, o è già ceduto: carica di nuovo il file', r.nome;
    end if;
    if exists (select from public.prestiti where tesseramento = v_tesseramento and dal > v_giorno) then
      raise exception '% ha un prestito che comincia dopo quella data', r.nome;
    end if;
    update public.prestiti set al = v_giorno where tesseramento = v_tesseramento and al > v_giorno;
    update public.tesseramenti set al = v_giorno where id = v_tesseramento;
  end loop;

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
    update public.tesseramenti set prezzo = case when costo is null then r.prezzo else prezzo end,
      costo = case when costo is not null then r.prezzo end
    where giocatore = r.giocatore and squadra = r.squadra and coalesce(costo, prezzo) = r.prima and al is null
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

-- Come prima, e torna anche il costo.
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

    update public.tesseramenti t set prezzo = (r.prima->>'prezzo')::int, costo = (r.prima->>'costo')::int,
      al = (r.prima->>'al')::date
    from interno.registro r
    where r.quando = c.creato_il and r.motivo = 'Caricamento ' || c.id and r.tabella = 'tesseramenti' and r.azione = 'update'
      and t.id = (r.dopo->>'id')::int and to_jsonb(t) @> r.dopo;
    get diagnostics n = row_count; v_fatte := v_fatte + n;

    update public.prestiti t set al = (r.prima->>'al')::date from interno.registro r
    where r.quando = c.creato_il and r.motivo = 'Caricamento ' || c.id and r.tabella = 'prestiti' and r.azione = 'update'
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
  exception
    when foreign_key_violation then
      raise exception 'Non si può più annullare: qualcosa registrato dopo dipende da questi dati';
    when exclusion_violation then
      raise exception 'Non si può più annullare: un giocatore uscito è già di un''altra squadra';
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

-- Come prima: con il prezzo segue il giocatore anche il costo.
create or replace function public.trattativa_approva(p_trattativa int, p_ufficiale boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trattative := interno.trattativa_da_decidere(p_trattativa, 'proposta');
  r record;
begin
  if p_ufficiale is not true then
    raise exception 'Prima va ufficializzata su WhatsApp';
  end if;
  lock table public.tesseramenti, public.prestiti in share row exclusive mode;
  perform interno.controlla_giocatori(t);
  perform set_config('interno.motivo', 'Trattativa ' || t.id, true);

  -- Chi va in prestito resta della sua squadra, con prezzo e contratto.
  insert into public.prestiti (tesseramento, squadra, dal, al, trattativa)
    select tt.id, case x.da when t.proponente then t.altra else t.proponente end, t.effetto_il, x.prestito_al, t.id
    from public.trattative_giocatori x join public.tesseramenti tt on tt.giocatore = x.giocatore and tt.al is null
    where x.trattativa = t.id and x.prestito_al is not null;
  -- Chi era in prestito e viene riscattato non lo è più.
  update public.prestiti p set al = t.effetto_il - 1
    from public.trattative_giocatori x join public.tesseramenti tt on tt.giocatore = x.giocatore and tt.al is null
    where x.trattativa = t.id and x.prestito_al is null and p.tesseramento = tt.id and p.al >= t.effetto_il;

  -- Il prezzo segue il giocatore. Il contratto resta sul tesseramento chiuso, quindi decade.
  for r in
    update public.tesseramenti tt set al = t.effetto_il
    from public.trattative_giocatori x
    where x.trattativa = t.id and x.prestito_al is null and tt.giocatore = x.giocatore and tt.al is null
    returning tt.giocatore, tt.squadra, tt.prezzo, tt.costo
  loop
    insert into public.tesseramenti (giocatore, squadra, prezzo, costo, dal)
      values (r.giocatore, case r.squadra when t.proponente then t.altra else t.proponente end, r.prezzo, r.costo,
        t.effetto_il);
  end loop;

  perform interno.movimenti_trattativa(t, t.crediti_altra - t.crediti_proponente, t.effetto_il,
    (select string_agg(g.nome, ', ' order by x.da <> t.proponente, g.nome)
      from public.trattative_giocatori x join public.giocatori g on g.id = x.giocatore where x.trattativa = t.id));
  update public.trattative set stato = 'approvata' where id = t.id;
end $$;
