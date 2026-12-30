-- Pagamenti futuri e condizioni di una trattativa (attività 5.7). Gli esiti arrivano con lo scadenzario (5.9).

create table public.condizioni (
  id int generated always as identity primary key,
  trattativa int not null references public.trattative on delete cascade,
  tipo text not null check (tipo in ('certa', 'evento', 'soglia', 'libera', 'gentiluomini')),
  giocatore int,
  paga int references public.squadre,
  importo int check (importo > 0),
  massimo int,
  scadenza date,
  testo text check (testo = btrim(testo) and testo <> ''),
  maturato int check (maturato >= 0),
  foreign key (trattativa, giocatore) references public.trattative_giocatori on delete set null (giocatore),
  constraint condizioni_importi check (
    case when tipo in ('libera', 'gentiluomini') then paga is null and importo is null and maturato is null
      else paga is not null and importo is not null and scadenza is not null end
  ),
  constraint condizioni_testo check (tipo = 'certa' or testo is not null),
  constraint condizioni_massimo check (massimo is null or tipo = 'evento' and massimo >= importo)
);
comment on column public.condizioni.tipo is
  'certa: importo a quella data; evento: importo per ogni volta; soglia: importo se succede; libera e gentiluomini: solo testo';
comment on column public.condizioni.paga is 'Un importo "negativo" lo paga chi di solito incassa';
comment on column public.condizioni.testo is 'Per un evento che cosa si conta, per una soglia che cosa deve succedere';
comment on column public.condizioni.maturato is 'Vuoto finché non si sa quanto è dovuto; zero se non è maturato niente';
create index condizioni_trattativa on public.condizioni (trattativa, giocatore);
create index condizioni_paga on public.condizioni (paga);
alter table public.condizioni enable row level security;
create trigger registra after insert or update or delete on public.condizioni
  for each row execute function interno.registra();
grant select on public.condizioni to authenticated;
-- Vale la regola della trattativa.
create policy lettura on public.condizioni for select to authenticated
  using ((select accesso.attivo()) and exists (select from public.trattative t where t.id = trattativa));

create function interno.condizioni_scrivi(t public.trattative, p_condizioni jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (select from jsonb_to_recordset(p_condizioni) as x (paga int) where paga not in (t.proponente, t.altra)) then
    raise exception 'Una condizione la paga una delle due squadre';
  end if;
  -- La bozza si salva spesso: se le condizioni sono le stesse non si riscrive niente.
  if (select jsonb_agg(to_jsonb(c) - 'id' - 'trattativa' - 'maturato' order by c.id) from public.condizioni c where c.trattativa = t.id)
    is not distinct from
    (select jsonb_agg(to_jsonb(x) - 'n' order by x.n) from rows from (
      jsonb_to_recordset(p_condizioni) as (tipo text, giocatore int, paga int, importo int, massimo int, scadenza date, testo text)
    ) with ordinality as x (tipo, giocatore, paga, importo, massimo, scadenza, testo, n)) then
    return;
  end if;
  delete from public.condizioni where trattativa = t.id;
  insert into public.condizioni (trattativa, tipo, giocatore, paga, importo, massimo, scadenza, testo)
    select t.id, x.tipo, x.giocatore, x.paga, x.importo, x.massimo, x.scadenza, x.testo from rows from (
      jsonb_to_recordset(p_condizioni) as (tipo text, giocatore int, paga int, importo int, massimo int, scadenza date, testo text)
    ) with ordinality as x (tipo, giocatore, paga, importo, massimo, scadenza, testo, n) order by x.n;
exception when check_violation or foreign_key_violation then
  raise exception 'Una condizione è incompleta: controllala e riprova';
end $$;

-- Come prima, con in più le condizioni. Chi ha ancora aperta la pagina di prima non le manda: restano com'erano.
drop function public.trattativa_salva(int, int, int, date, jsonb);
create function public.trattativa_salva(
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
  insert into public.trattative_giocatori (trattativa, giocatore, da)
    select t.id, x.giocatore, x.da from jsonb_to_recordset(p_giocatori) as x (giocatore int, da int)
    on conflict do nothing;
  if p_condizioni is not null then
    perform interno.condizioni_scrivi(t, p_condizioni);
  end if;
end $$;
grant execute on function public.trattativa_salva(int, int, int, date, jsonb, jsonb) to authenticated;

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
    insert into public.trattative_giocatori (trattativa, giocatore, da)
      select v_id, giocatore, da from public.trattative_giocatori where trattativa = t.id;
    insert into public.condizioni (trattativa, tipo, giocatore, paga, importo, massimo, scadenza, testo)
      select v_id, tipo, giocatore, paga, importo, massimo, scadenza, testo from public.condizioni where trattativa = t.id order by id;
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
  perform set_config('interno.motivo', 'Trattativa ' || t.id, true);

  -- Il prezzo segue il giocatore. Il contratto resta sul tesseramento chiuso, quindi decade.
  for r in
    update public.tesseramenti tt set al = t.effetto_il
    from public.trattative_giocatori x
    where x.trattativa = t.id and tt.giocatore = x.giocatore and tt.al is null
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
