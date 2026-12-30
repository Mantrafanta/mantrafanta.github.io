-- Sessioni di mercato (attività 5.2). Le apre e le chiude il Triumvirato, con le date.
-- A mercato chiuso una trattativa resta bozza: chi la propone passa da interno.richiedi_mercato_aperto (attività 5.3).

create table public.sessioni (
  id int generated always as identity primary key,
  nome text not null check (nome = btrim(nome) and nome <> ''),
  dal date not null,
  al date,
  check (dal <= al),
  constraint sessioni_una_alla_volta exclude using gist (daterange(dal, al, '[]') with operator(pg_catalog.&&))
);
comment on column public.sessioni.dal is 'Primo giorno di mercato aperto';
comment on column public.sessioni.al is 'Ultimo giorno di mercato aperto; vuoto se non è ancora deciso';
alter table public.sessioni enable row level security;
create trigger registra after insert or update or delete on public.sessioni
  for each row execute function interno.registra();
grant select on public.sessioni to authenticated;
create policy lettura on public.sessioni for select to authenticated using ((select accesso.attivo()));

create function interno.sessione_aperta() returns int
language sql stable set search_path = '' as $$
  select id from public.sessioni
  where (now() at time zone 'Europe/Rome')::date between dal and coalesce(al, 'infinity')
$$;
comment on function interno.sessione_aperta is 'La sessione di oggi; vuoto se il mercato è chiuso';

create function interno.richiedi_mercato_aperto() returns int
language plpgsql stable set search_path = '' as $$
declare v_id int := interno.sessione_aperta();
begin
  if v_id is null then
    raise exception 'Il mercato è chiuso: puoi solo salvare una bozza';
  end if;
  return v_id;
end $$;

-- Senza p_sessione ne crea una nuova. Di una già iniziata si cambia solo il nome e l'ultimo giorno.
create function public.sessione_salva(p_sessione int, p_nome text, p_dal date, p_al date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  s public.sessioni;
  v_id int;
begin
  perform accesso.richiedi_triumvirato();
  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Scrivi il nome della sessione';
  end if;
  if p_dal is null then
    raise exception 'Manca il primo giorno';
  end if;
  if p_al < p_dal then
    raise exception 'L''ultimo giorno viene prima del primo';
  end if;
  if p_al < v_oggi then
    raise exception 'L''ultimo giorno è già passato';
  end if;
  begin
    if p_sessione is null then
      insert into public.sessioni (nome, dal, al) values (btrim(p_nome), p_dal, p_al) returning id into v_id;
      return v_id;
    end if;
    select * into s from public.sessioni where id = p_sessione for update;
    if not found then
      raise exception 'Questa sessione non esiste più';
    end if;
    if s.al < v_oggi then
      raise exception 'Questa sessione è finita: per riaprire il mercato creane una nuova';
    end if;
    if s.dal <= v_oggi and p_dal <> s.dal then
      raise exception 'La sessione è già iniziata: il primo giorno non si cambia';
    end if;
    update public.sessioni set nome = btrim(p_nome), dal = p_dal, al = p_al where id = p_sessione;
    return p_sessione;
  exception when exclusion_violation then
    raise exception 'In queste date c''è già un''altra sessione';
  end;
end $$;
grant execute on function public.sessione_salva(int, text, date, date) to authenticated;

create function public.sessione_elimina(p_sessione int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform accesso.richiedi_triumvirato();
  delete from public.sessioni where id = p_sessione and dal > (now() at time zone 'Europe/Rome')::date;
  if not found then
    raise exception 'Si elimina solo una sessione non ancora iniziata: di questa puoi cambiare l''ultimo giorno';
  end if;
end $$;
grant execute on function public.sessione_elimina(int) to authenticated;
