-- Trattative: bozza e proposta (attività 5.3). Elenco e ritiro arrivano con la 5.5, l'approvazione con la 5.6,
-- pagamenti futuri, condizioni e prestiti con la 5.7 e la 5.8.
-- Una bozza la vede solo chi l'ha scritta; da quando è proposta la vedono tutti.

create table public.trattative (
  id int generated always as identity primary key,
  proponente int not null references public.squadre,
  altra int not null references public.squadre,
  crediti_proponente int not null default 0 check (crediti_proponente >= 0),
  crediti_altra int not null default 0 check (crediti_altra >= 0),
  effetto_il date,
  stato text not null default 'bozza' check (stato in ('bozza', 'proposta', 'approvata', 'respinta', 'annullata')),
  sessione int references public.sessioni,
  autore uuid not null references public.utenti,
  creata_il timestamptz not null default now(),
  proposta_il timestamptz,
  check (proponente <> altra),
  check (stato = 'bozza' or (sessione is not null and effetto_il is not null and proposta_il is not null))
);
comment on column public.trattative.crediti_proponente is 'Crediti che il proponente paga all''altra squadra';
comment on column public.trattative.crediti_altra is 'Crediti che l''altra squadra paga al proponente';
comment on column public.trattative.effetto_il is 'Il giorno in cui giocatori e crediti passano di squadra';
create index trattative_proponente on public.trattative (proponente);
create index trattative_altra on public.trattative (altra);
create index trattative_sessione on public.trattative (sessione);
create index trattative_autore on public.trattative (autore);
alter table public.trattative enable row level security;

create table public.trattative_giocatori (
  trattativa int not null references public.trattative on delete cascade,
  giocatore int not null references public.giocatori,
  da int not null references public.squadre,
  primary key (trattativa, giocatore)
);
comment on column public.trattative_giocatori.da is 'La squadra che lo cede: l''altra lo riceve';
create index trattative_giocatori_giocatore on public.trattative_giocatori (giocatore);
create index trattative_giocatori_da on public.trattative_giocatori (da);
alter table public.trattative_giocatori enable row level security;

create trigger registra after insert or update or delete on public.trattative
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.trattative_giocatori
  for each row execute function interno.registra();

grant select on public.trattative, public.trattative_giocatori to authenticated;
create policy lettura on public.trattative for select to authenticated
  using ((select accesso.attivo()) and (stato <> 'bozza' or autore = (select auth.uid())));
-- Vale la regola della trattativa: chi non la vede non ne vede i giocatori.
create policy lettura on public.trattative_giocatori for select to authenticated
  using (exists (select from public.trattative t where t.id = trattativa));

-- La bozza di chi sta chiedendo, bloccata fino a fine operazione.
create function interno.mia_bozza(p_trattativa int) returns public.trattative
language plpgsql set search_path = '' as $$
declare t public.trattative;
begin
  select * into t from public.trattative where id = p_trattativa and autore = (select auth.uid()) for update;
  if not found then
    raise exception 'Questa bozza non esiste più';
  end if;
  perform accesso.richiedi_squadra(t.proponente);
  if t.stato <> 'bozza' then
    raise exception 'Questa trattativa è già stata proposta: non si modifica più';
  end if;
  return t;
end $$;

create function public.trattativa_crea(p_altra int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_mia int := accesso.squadra();
  v_id int;
begin
  perform accesso.richiedi_squadra(v_mia);
  if p_altra = v_mia then
    raise exception 'Scegli un''altra squadra';
  end if;
  insert into public.trattative (proponente, altra, autore) values (v_mia, p_altra, (select auth.uid()))
    returning id into v_id;
  return v_id;
end $$;
grant execute on function public.trattativa_crea(int) to authenticated;

-- Una bozza si salva anche incompleta e a mercato chiuso. p_giocatori: [{"giocatore", "da"}].
create function public.trattativa_salva(
  p_trattativa int, p_crediti_proponente int, p_crediti_altra int, p_effetto_il date, p_giocatori jsonb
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
end $$;
grant execute on function public.trattativa_salva(int, int, int, date, jsonb) to authenticated;

-- Una bozza non è ancora di nessun altro: si può buttare. Dopo la proposta una trattativa si annulla e resta.
create function public.trattativa_elimina_bozza(p_trattativa int) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.trattative := interno.mia_bozza(p_trattativa);
begin
  delete from public.trattative where id = t.id;
end $$;
grant execute on function public.trattativa_elimina_bozza(int) to authenticated;

create function public.trattativa_proponi(p_trattativa int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  t public.trattative := interno.mia_bozza(p_trattativa);
  v_sessione int := interno.richiedi_mercato_aperto();
  r record;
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
  for r in
    select g.nome, s.nome as squadra, ro.proprietaria is not distinct from x.da as suo, ro.prestito_al
    from public.trattative_giocatori x
    join public.giocatori g on g.id = x.giocatore
    join public.squadre s on s.id = x.da
    left join public.rose ro on ro.giocatore = x.giocatore
    where x.trattativa = t.id
  loop
    if not r.suo then
      raise exception '% non è più di %: toglilo dalla trattativa', r.nome, r.squadra;
    end if;
    if r.prestito_al is not null then
      raise exception '% è in prestito: per ora non si può scambiare', r.nome;
    end if;
  end loop;
  update public.trattative set stato = 'proposta', sessione = v_sessione, proposta_il = now() where id = t.id;
end $$;
grant execute on function public.trattativa_proponi(int) to authenticated;
