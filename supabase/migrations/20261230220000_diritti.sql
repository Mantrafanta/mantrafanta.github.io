-- Prestiti, riscatti, recompra, proroghe e interruzioni (attività 5.8, regolamento 13.5).
-- Un diritto è una condizione della trattativa: lo ha una delle due squadre, su un giocatore scambiato.

alter table public.trattative_giocatori add column prestito_al date;
comment on column public.trattative_giocatori.prestito_al is 'Ultimo giorno di prestito; vuoto se passa a titolo definitivo';

alter table public.prestiti
  add column trattativa int references public.trattative,
  add column interrotto_il date;
comment on column public.prestiti.trattativa is 'Vuota per un prestito arrivato da un file';
comment on column public.prestiti.interrotto_il is 'Il giocatore ha lasciato la Serie A prima della fine';
create index prestiti_trattativa on public.prestiti (trattativa);

alter table public.condizioni
  add column dal date,
  add column fino_al date,
  add column esercitata_il date,
  add column rinuncia int,
  drop constraint condizioni_tipo_check,
  drop constraint condizioni_importo_check,
  drop constraint condizioni_importi,
  drop constraint condizioni_testo,
  add constraint condizioni_tipo_check check (tipo in (
    'certa', 'evento', 'soglia', 'libera', 'gentiluomini', 'riscatto', 'obbligo', 'controriscatto', 'recompra', 'proroga')),
  add constraint condizioni_importi check (
    case
      when tipo in ('libera', 'gentiluomini') then paga is null and importo is null and maturato is null
      when tipo in ('certa', 'evento', 'soglia') then paga is not null and importo > 0 and scadenza is not null
      else paga is not null and importo >= 0 and (scadenza is not null or tipo = 'recompra')
    end is true
  ),
  add constraint condizioni_testo check (testo is not null or tipo not in ('evento', 'soglia', 'libera', 'gentiluomini')),
  add constraint condizioni_diritti check (
    (tipo = 'proroga') = (fino_al is not null) and dal <= scadenza is not false
    and (tipo in ('riscatto', 'obbligo', 'controriscatto', 'recompra', 'proroga') or num_nonnulls(dal, esercitata_il, rinuncia) = 0)
  );
comment on column public.condizioni.paga is
  'Un importo "negativo" lo paga chi di solito incassa. Per un diritto è la squadra che lo esercita';
comment on column public.condizioni.scadenza is 'Vuota per una recompra: scade i giorni del parametro prima dell''asta principale';
comment on column public.condizioni.dal is 'Da quando si può esercitare; vuoto se da subito';
comment on column public.condizioni.fino_al is 'Il nuovo ultimo giorno di prestito, per una proroga';
comment on column public.condizioni.esercitata_il is 'Se "maturato" è vuoto, il passaggio aspetta la data dell''asta principale';
comment on column public.condizioni.rinuncia is 'La trattativa di un terzo per cui il titolare rinuncia alla recompra. Senza chiave esterna: per l''API condizioni e trattative devono avere un solo legame';
create index condizioni_giocatore on public.condizioni (giocatore);

-- A che punto è ogni diritto oggi: lo stesso conto per chi legge e per le funzioni che lo esercitano.
create view public.diritti with (security_invoker = true) as
select c.id, c.trattativa, c.giocatore, c.tipo, c.paga as titolare, x.cedente, x.ricevente, s.entro, terzo.id as terzo, terzo.entro as terzo_entro,
  c.esercitata_il, c.maturato is not null as registrato,
  case
    when c.esercitata_il is not null then 'esercitato'
    when t.stato <> 'approvata' or t.effetto_il > oggi.giorno or c.dal > oggi.giorno then 'futuro'
    when not v.valido then 'decaduto'
    when s.entro < oggi.giorno and c.tipo <> 'obbligo' then 'scaduto'
    when c.rinuncia = terzo.id or terzo.entro < oggi.giorno then 'sospeso'
    when c.tipo = 'controriscatto' and not v.riscattato then 'futuro'
    else 'aperto'
  end as stato
from (select (now() at time zone 'Europe/Rome')::date as giorno) oggi
cross join public.condizioni c
join public.trattative t on t.id = c.trattativa
join public.stagioni st on st.stato = 'in_corso'
join public.trattative_giocatori g on g.trattativa = c.trattativa and g.giocatore = c.giocatore
cross join lateral (
  select g.da as cedente, case g.da when t.proponente then t.altra else t.proponente end as ricevente
) x
left join public.tesseramenti tt on tt.giocatore = c.giocatore and tt.al is null
cross join lateral (
  select coalesce(c.scadenza, (
    select min(a.asta_il - pa.valore::int) from public.stagioni a
    join public.parametri pa on pa.stagione = st.anno and pa.chiave = 'recompra_giorni_prima_asta'
    where a.asta_il - pa.valore::int >= t.effetto_il
  )) as entro
) s
cross join lateral (
  select exists (select from public.condizioni r where r.trattativa = c.trattativa and r.giocatore = c.giocatore
    and r.tipo in ('riscatto', 'obbligo') and r.esercitata_il is not null) as riscattato
) r
cross join lateral (
  select r.riscattato, case c.tipo
    when 'recompra' then tt.squadra = x.ricevente and tt.dal = t.effetto_il
    when 'controriscatto' then tt.squadra = x.ricevente or tt.squadra = x.cedente and exists (
      select from public.prestiti p where p.tesseramento = tt.id and p.trattativa = t.id and p.interrotto_il is null)
    else not r.riscattato and exists (
      select from public.prestiti p where p.tesseramento = tt.id and p.trattativa = t.id and p.interrotto_il is null)
  end is true as valido
) v
-- La prima trattativa di altri ancora da approvare: il titolare ha qualche giorno per rispondere.
left join lateral (
  select q.id, (q.proposta_il at time zone 'Europe/Rome')::date + pa.valore::int as entro
  from public.trattative q
  join public.trattative_giocatori qg on qg.trattativa = q.id and qg.giocatore = c.giocatore
  join public.parametri pa on pa.stagione = st.anno and pa.chiave = 'recompra_giorni_risposta'
  where c.tipo = 'recompra' and q.stato = 'proposta' and c.paga not in (q.proponente, q.altra)
  order by q.proposta_il, q.id limit 1
) terzo on true
where c.tipo in ('riscatto', 'obbligo', 'controriscatto', 'recompra', 'proroga');
comment on column public.diritti.entro is 'Ultimo giorno utile; vuoto se dipende da un''asta principale che non ha ancora una data';
comment on column public.diritti.registrato is 'Falso se, dopo l''esercizio, il passaggio aspetta la data dell''asta principale';
comment on column public.diritti.stato is 'futuro, aperto, esercitato, scaduto, decaduto; sospeso: perso per la trattativa di un terzo';
grant select on public.diritti to authenticated;

create or replace function interno.condizioni_scrivi(t public.trattative, p_condizioni jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (select from jsonb_to_recordset(p_condizioni) as x (paga int) where paga not in (t.proponente, t.altra)) then
    raise exception 'Una condizione la paga una delle due squadre';
  end if;
  -- La bozza si salva spesso: se le condizioni sono le stesse non si riscrive niente.
  if (select jsonb_agg(to_jsonb(c) - '{id,trattativa,maturato,esercitata_il,rinuncia}'::text[] order by c.id) from public.condizioni c where c.trattativa = t.id)
    is not distinct from
    (select jsonb_agg(to_jsonb(x) - 'n' order by x.n) from rows from (
      jsonb_to_recordset(p_condizioni) as (tipo text, giocatore int, paga int, importo int, massimo int, scadenza date, testo text,
        dal date, fino_al date)
    ) with ordinality as x (tipo, giocatore, paga, importo, massimo, scadenza, testo, dal, fino_al, n)) then
    return;
  end if;
  delete from public.condizioni where trattativa = t.id;
  insert into public.condizioni (trattativa, tipo, giocatore, paga, importo, massimo, scadenza, testo, dal, fino_al)
    select t.id, x.tipo, x.giocatore, x.paga, x.importo, x.massimo, x.scadenza, x.testo, x.dal, x.fino_al from rows from (
      jsonb_to_recordset(p_condizioni) as (tipo text, giocatore int, paga int, importo int, massimo int, scadenza date, testo text,
        dal date, fino_al date)
    ) with ordinality as x (tipo, giocatore, paga, importo, massimo, scadenza, testo, dal, fino_al, n) order by x.n;
exception when check_violation or foreign_key_violation then
  raise exception 'Una condizione è incompleta: controllala e riprova';
end $$;

-- Come prima, con in più il prestito.
create or replace function public.trattativa_salva(
  p_trattativa int, p_crediti_proponente int, p_crediti_altra int, p_effetto_il date, p_giocatori jsonb,
  p_condizioni jsonb default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.trattative := interno.mia_bozza(p_trattativa);
begin
  if p_crediti_proponente is null or p_crediti_altra is null or least(p_crediti_proponente, p_crediti_altra) < 0 then
    raise exception 'I crediti sono un numero intero, da zero in su';
  end if;
  if exists (select from jsonb_to_recordset(p_giocatori) as x (da int) where da is null or da not in (t.proponente, t.altra)) then
    raise exception 'Un giocatore può cederlo solo una delle due squadre';
  end if;
  update public.trattative set crediti_proponente = p_crediti_proponente, crediti_altra = p_crediti_altra, effetto_il = p_effetto_il
    where id = t.id;
  delete from public.trattative_giocatori g where g.trattativa = t.id
    and not exists (select from jsonb_to_recordset(p_giocatori) as x (giocatore int, da int)
      where x.giocatore = g.giocatore and x.da = g.da);
  insert into public.trattative_giocatori as g (trattativa, giocatore, da, prestito_al)
    select t.id, x.giocatore, x.da, x.prestito_al
      from jsonb_to_recordset(p_giocatori) as x (giocatore int, da int, prestito_al date)
    on conflict (trattativa, giocatore) do update set prestito_al = excluded.prestito_al
      where g.prestito_al is distinct from excluded.prestito_al;
  if p_condizioni is not null then
    perform interno.condizioni_scrivi(t, p_condizioni);
  end if;
end $$;

-- Ciò che deve tornare prima di proporre un prestito o un diritto.
create function interno.controlla_diritti(t public.trattative) returns void
language plpgsql set search_path = '' as $$
declare
  r record;
  v_nome text;
begin
  select g.nome into v_nome from public.trattative_giocatori x join public.giocatori g on g.id = x.giocatore
    where x.trattativa = t.id and x.prestito_al <= t.effetto_il;
  if found then
    raise exception 'Il prestito di % finisce prima di cominciare: controlla le date', v_nome;
  end if;
  for r in
    select c.*, g.nome, x.prestito_al, x.da, exists (select from public.condizioni y
      where y.trattativa = t.id and y.giocatore = c.giocatore and y.tipo in ('riscatto', 'obbligo')) as con_riscatto
    from public.condizioni c
    left join public.trattative_giocatori x on x.trattativa = t.id and x.giocatore = c.giocatore
    left join public.giocatori g on g.id = c.giocatore
    where c.trattativa = t.id and c.tipo in ('riscatto', 'obbligo', 'controriscatto', 'recompra', 'proroga')
    order by c.id
  loop
    if r.nome is null then
      raise exception 'Riscatti, recompra e proroghe riguardano un giocatore dello scambio';
    end if;
    if (r.tipo = 'recompra') <> (r.prestito_al is null) then
      raise exception '%: la recompra vale per una cessione definitiva, gli altri diritti per un prestito', r.nome;
    end if;
    if (r.paga = r.da) <> (r.tipo in ('recompra', 'controriscatto')) then
      raise exception '%: il diritto è della squadra sbagliata', r.nome;
    end if;
    if r.tipo = 'controriscatto' and not r.con_riscatto then
      raise exception '%: senza un riscatto non c''è controriscatto', r.nome;
    end if;
    if r.tipo = 'proroga' and (r.scadenza > r.prestito_al or r.fino_al <= r.prestito_al) then
      raise exception '%: la proroga si decide entro la fine del prestito e lo allunga', r.nome;
    end if;
  end loop;
end $$;

-- Come prima, con in più i riscatti: finché l'altra squadra può esercitarne uno, il giocatore è impegnato.
create or replace function interno.controlla_giocatori(t public.trattative) returns void
language plpgsql set search_path = '' as $$
declare r record;
begin
  for r in
    select g.nome, s.nome as squadra, tt.squadra is not distinct from x.da as suo, tt.dal,
      exists (select from public.prestiti p where p.tesseramento = tt.id and p.al >= t.effetto_il) as prestato,
      exists (select from public.diritti d where d.giocatore = x.giocatore and (
        d.tipo in ('riscatto', 'obbligo') and d.stato = 'aperto' or d.stato = 'esercitato' and not d.registrato
      )) as riscatto
    from public.trattative_giocatori x
    join public.giocatori g on g.id = x.giocatore
    join public.squadre s on s.id = x.da
    left join public.tesseramenti tt on tt.giocatore = x.giocatore and tt.al is null
    where x.trattativa = t.id
    order by g.nome
  loop
    if not r.suo then
      raise exception '% non è più di %: toglilo dalla trattativa', r.nome, r.squadra;
    end if;
    if r.prestato then
      raise exception '% è in prestito: si può scambiare solo quando torna', r.nome;
    end if;
    if r.riscatto then
      raise exception 'Su % c''è un riscatto ancora aperto o già esercitato', r.nome;
    end if;
    if r.dal > t.effetto_il then
      raise exception '% arriva a % solo dopo la data di effetto', r.nome, r.squadra;
    end if;
  end loop;
end $$;

create or replace function public.trattativa_proponi(p_trattativa int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  t public.trattative := interno.mia_bozza(p_trattativa);
  v_sessione int := interno.richiedi_mercato_aperto();
begin
  if t.effetto_il is null then
    raise exception 'Manca la data di effetto';
  end if;
  if t.effetto_il < v_oggi then
    raise exception 'La data di effetto è già passata';
  end if;
  if not exists (select from public.trattative_giocatori where trattativa = t.id) then
    raise exception 'Scegli almeno un giocatore';
  end if;
  if exists (select from public.condizioni where trattativa = t.id and scadenza < t.effetto_il) then
    raise exception 'Una condizione scade prima della data di effetto';
  end if;
  perform interno.controlla_diritti(t);
  perform interno.controlla_giocatori(t);
  update public.trattative set stato = 'proposta', sessione = v_sessione, proposta_il = now() where id = t.id;
end $$;

create or replace function public.trattativa_ritira(p_trattativa int, p_correggi boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare
  t public.trattative;
  v_id int;
begin
  select * into t from public.trattative where id = p_trattativa and stato <> 'bozza' for update;
  if not found then
    raise exception 'Questa trattativa non esiste';
  end if;
  perform accesso.richiedi_squadra(t.proponente);
  if t.stato <> 'proposta' then
    raise exception 'Questa trattativa è già stata %: non si può più ritirare', t.stato;
  end if;
  update public.trattative set stato = 'annullata' where id = t.id;
  if p_correggi then
    insert into public.trattative (proponente, altra, crediti_proponente, crediti_altra, effetto_il, autore)
      values (t.proponente, t.altra, t.crediti_proponente, t.crediti_altra, t.effetto_il, (select auth.uid()))
      returning id into v_id;
    insert into public.trattative_giocatori (trattativa, giocatore, da, prestito_al)
      select v_id, giocatore, da, prestito_al from public.trattative_giocatori where trattativa = t.id;
    insert into public.condizioni (trattativa, tipo, giocatore, paga, importo, massimo, scadenza, testo, dal, fino_al)
      select v_id, tipo, giocatore, paga, importo, massimo, scadenza, testo, dal, fino_al
        from public.condizioni where trattativa = t.id order by id;
  end if;
  return v_id;
end $$;

create or replace function public.trattativa_approva(p_trattativa int, p_ufficiale boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trattative := interno.trattativa_da_decidere(p_trattativa, 'proposta');
  v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
  v_giocatori text;
  r record;
begin
  if p_ufficiale is not true then
    raise exception 'Prima va ufficializzata su WhatsApp';
  end if;
  lock table public.tesseramenti, public.prestiti in share row exclusive mode;
  perform interno.controlla_giocatori(t);
  -- Chi ha una recompra ha qualche giorno per rispondere alla trattativa di un terzo.
  select g.nome, s.nome as squadra, (t.proposta_il at time zone 'Europe/Rome')::date
      + interno.parametro(v_stagione, 'recompra_giorni_risposta')::int as entro into r
    from public.diritti d
    join public.trattative_giocatori x on x.trattativa = t.id and x.giocatore = d.giocatore
    join public.condizioni c on c.id = d.id
    join public.giocatori g on g.id = d.giocatore
    join public.squadre s on s.id = d.titolare
    where d.tipo = 'recompra' and d.stato in ('aperto', 'sospeso') and d.titolare not in (t.proponente, t.altra)
      and c.rinuncia is distinct from t.id limit 1;
  if r.entro >= (now() at time zone 'Europe/Rome')::date then
    raise exception '% ha la recompra su % e può rispondere fino al %', r.squadra, r.nome, to_char(r.entro, 'DD/MM/YYYY');
  end if;
  perform set_config('interno.motivo', 'Trattativa ' || t.id, true);

  -- Chi va in prestito resta della sua squadra, con prezzo e contratto.
  insert into public.prestiti (tesseramento, squadra, dal, al, trattativa)
    select tt.id, case x.da when t.proponente then t.altra else t.proponente end, t.effetto_il, x.prestito_al, t.id
    from public.trattative_giocatori x join public.tesseramenti tt on tt.giocatore = x.giocatore and tt.al is null
    where x.trattativa = t.id and x.prestito_al is not null;

  -- Il prezzo segue il giocatore. Il contratto resta sul tesseramento chiuso, quindi decade.
  for r in
    update public.tesseramenti tt set al = t.effetto_il
    from public.trattative_giocatori x
    where x.trattativa = t.id and x.prestito_al is null and tt.giocatore = x.giocatore and tt.al is null
    returning tt.giocatore, tt.squadra, tt.prezzo
  loop
    insert into public.tesseramenti (giocatore, squadra, prezzo, dal)
      values (r.giocatore, case r.squadra when t.proponente then t.altra else t.proponente end, r.prezzo, t.effetto_il);
  end loop;

  select string_agg(g.nome, ', ' order by x.da <> t.proponente, g.nome) into v_giocatori
    from public.trattative_giocatori x join public.giocatori g on g.id = x.giocatore where x.trattativa = t.id;
  perform interno.movimenti_trattativa(t, t.crediti_altra - t.crediti_proponente, t.effetto_il, v_giocatori);

  -- Un importo a data certa non dipende da niente: si registra subito con la sua data. Se cade dopo il 30 giugno
  -- di questa stagione resta aperto.
  for r in
    update public.condizioni set maturato = importo
    where trattativa = t.id and tipo = 'certa' and scadenza < make_date(v_stagione + 1, 7, 1)
    returning paga, importo, scadenza
  loop
    perform interno.movimenti_trattativa(t, case r.paga when t.altra then r.importo else -r.importo end, r.scadenza,
      v_giocatori || ', pagamento a data certa');
  end loop;
  update public.trattative set stato = 'approvata' where id = t.id;
end $$;

-- Il passaggio e i crediti di un diritto già esercitato. Dal 30 giugno vale dall'asta principale: se la sua data
-- o la sua stagione non ci sono ancora, si riprova quando arrivano.
create function interno.diritto_registra(p_condizione int) returns void
language plpgsql set search_path = '' as $$
declare
  c public.condizioni;
  t public.trattative;
  d public.diritti;
  tt public.tesseramenti;
  v_dal date;
begin
  select * into c from public.condizioni where id = p_condizione;
  select * into t from public.trattative where id = c.trattativa;
  select * into d from public.diritti where id = c.id;
  v_dal := c.esercitata_il;
  if c.tipo <> 'proroga' then
    if to_char(v_dal, 'MMDD') >= '0630' then
      select case when asta_il is not null then greatest(asta_il, v_dal) end into v_dal from public.stagioni where anno = extract(year from v_dal);
    end if;
    if (v_dal < (select make_date(anno + 1, 7, 1) from public.stagioni where stato = 'in_corso')) is not true then
      return;
    end if;
  end if;
  select * into strict tt from public.tesseramenti where giocatore = c.giocatore and al is null;
  if c.tipo = 'proroga' then
    update public.prestiti set al = c.fino_al where tesseramento = tt.id and trattativa = t.id and interrotto_il is null;
  else
    -- Un controriscatto può seguire un riscatto che ha effetto più avanti.
    v_dal := greatest(v_dal, tt.dal);
    update public.prestiti set al = v_dal - 1 where tesseramento = tt.id and al >= v_dal;
    update public.tesseramenti set al = v_dal where id = tt.id;
    insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (c.giocatore, c.paga, tt.prezzo, v_dal);
  end if;
  perform interno.movimenti_trattativa(t, case c.paga when t.altra then c.importo else -c.importo end, v_dal,
    (select nome from public.giocatori where id = c.giocatore) || case c.tipo
      when 'obbligo' then ', obbligo di riscatto' else ', ' || c.tipo end);
  update public.condizioni set maturato = c.importo where id = c.id;
end $$;

create function public.diritto_esercita(p_diritto int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_giorno date := v_oggi;
  d public.diritti;
begin
  lock table public.tesseramenti, public.prestiti, public.condizioni in share row exclusive mode;
  select * into d from public.diritti where id = p_diritto;
  if not found then
    raise exception 'Questo diritto non esiste';
  end if;
  if d.tipo = 'obbligo' and d.entro <= v_oggi then
    -- Un obbligo scaduto è dovuto: lo può registrare anche chi cede il giocatore, e vale dal suo giorno.
    if accesso.squadra() is distinct from d.cedente then
      perform accesso.richiedi_squadra(d.titolare);
    end if;
    v_giorno := d.entro;
  else
    perform accesso.richiedi_squadra(d.titolare);
  end if;
  case d.stato
    when 'aperto' then null;
    when 'esercitato' then raise exception 'È già stato esercitato';
    when 'scaduto' then raise exception 'È scaduto il %', to_char(d.entro, 'DD/MM/YYYY');
    when 'sospeso' then raise exception 'Per la trattativa in corso con un''altra squadra non si può più esercitare';
    when 'decaduto' then raise exception 'Non vale più: il giocatore ha cambiato squadra o il prestito è stato interrotto';
    else raise exception 'Non si può ancora esercitare';
  end case;
  if exists (select from public.prestiti p join public.tesseramenti tt on tt.id = p.tesseramento and tt.al is null
    where tt.giocatore = d.giocatore and case when p.trattativa = d.trattativa then p.dal >= v_giorno else p.al >= v_giorno end) then
    raise exception '%', case d.tipo when 'recompra' then 'È in prestito: si può esercitare quando torna'
      else 'Il prestito è appena cominciato: si può esercitare da domani' end;
  end if;
  perform set_config('interno.motivo', 'Trattativa ' || d.trattativa, true);
  update public.condizioni set esercitata_il = v_giorno where id = d.id;
  perform interno.diritto_registra(d.id);
end $$;
grant execute on function public.diritto_esercita(int) to authenticated;

create function interno.diritti_in_attesa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_id int;
begin
  for v_id in select id from public.condizioni where esercitata_il is not null and maturato is null
    order by tipo = 'controriscatto', id
  loop
    perform interno.diritto_registra(v_id);
  end loop;
  return null;
end $$;
create trigger diritti_in_attesa after insert or update on public.stagioni
  for each statement execute function interno.diritti_in_attesa();

create function public.recompra_rinuncia(p_diritto int, p_trattativa int) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.diritti;
begin
  select * into d from public.diritti where id = p_diritto and terzo = p_trattativa;
  if not found then
    raise exception 'Questa trattativa non aspetta più una risposta';
  end if;
  perform accesso.richiedi_squadra(d.titolare);
  update public.condizioni set rinuncia = p_trattativa where id = d.id;
end $$;
grant execute on function public.recompra_rinuncia(int, int) to authenticated;

-- Il giocatore lascia la Serie A prima della fine del prestito: torna parte del costo oppure arriva un sostituto.
create function public.prestito_interrompi(
  p_prestito int, p_data date, p_costo int default null, p_sostituto int default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
  p public.prestiti;
  tt public.tesseramenti;
  g public.giocatori;
  s record;
  v_rimborso int;
begin
  perform accesso.richiedi_triumvirato();
  lock table public.tesseramenti, public.prestiti in share row exclusive mode;
  select * into p from public.prestiti where id = p_prestito;
  if not found or p.al < v_oggi or p.interrotto_il is not null then
    raise exception 'Questo prestito non è più in corso';
  end if;
  select * into tt from public.tesseramenti where id = p.tesseramento;
  if accesso.squadra() in (tt.squadra, p.squadra) then
    raise exception 'È un prestito della tua squadra: serve un altro membro del Triumvirato';
  end if;
  if p_data is null or p_data > v_oggi or p_data < p.dal then
    raise exception 'La data deve essere tra l''inizio del prestito e oggi';
  end if;
  if num_nonnulls(p_costo, p_sostituto) <> 1 or p_costo < 0 then
    raise exception 'Indica il costo del prestito oppure il sostituto';
  end if;
  select * into g from public.giocatori where id = tt.giocatore;
  perform set_config('interno.motivo', 'Prestito interrotto: ' || g.nome, true);
  update public.prestiti set al = p_data, interrotto_il = p_data where id = p.id;

  if p_sostituto is null then
    v_rimborso := ceil(p_costo * interno.parametro(v_stagione, 'prestito_interrotto_percento') / 100);
    insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, autore)
    select v_stagione, x.squadra, p_data, 'trattativa', g.nome || ', prestito interrotto', x.importo,
      coalesce((select coalesce(codice, 'Trattativa ' || id) from public.trattative where id = p.trattativa), 'Prestito ' || p.id),
      (select auth.uid())
    from (values (p.squadra, v_rimborso), (tt.squadra, -v_rimborso)) as x (squadra, importo) where x.importo <> 0;
    return;
  end if;

  select y.nome, y.ruoli, z.id as tesseramento, z.squadra, z.dal into s
    from public.giocatori y left join public.tesseramenti z on z.giocatore = y.id and z.al is null where y.id = p_sostituto;
  if s.squadra is distinct from tt.squadra or s.dal > v_oggi or p_sostituto = g.id then
    raise exception 'Il sostituto deve essere un altro giocatore di chi lo aveva prestato';
  end if;
  if not s.ruoli && g.ruoli then
    raise exception '% non ha un ruolo in comune con %', s.nome, g.nome;
  end if;
  begin
    insert into public.prestiti (tesseramento, squadra, dal, al, trattativa)
      values (s.tesseramento, p.squadra, v_oggi, p.al, p.trattativa);
  exception when exclusion_violation then
    raise exception '% è già in prestito', s.nome;
  end;
end $$;
grant execute on function public.prestito_interrompi(int, date, int, int) to authenticated;
