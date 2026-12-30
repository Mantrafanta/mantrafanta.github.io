-- Utenti, ruoli e permessi di lettura (attività 2.2).
-- Regola generale: chi è attivo legge, nessuno scrive direttamente nelle tabelle.
-- Le modifiche passeranno da funzioni che controllano ruolo e squadra e lasciano traccia.

create table public.utenti (
  id uuid primary key references auth.users,
  nome text not null check (nome = btrim(nome) and nome <> ''),
  squadra int references public.squadre,
  triumvirato boolean not null default false,
  admin boolean not null default false,
  sospeso boolean not null default false
);
comment on column public.utenti.squadra is 'La squadra di cui è presidente; vuota se non ne ha una';
create unique index utenti_un_presidente on public.utenti (squadra) where squadra is not null;
alter table public.utenti enable row level security;

-- Domande sui permessi di chi sta chiedendo. Lo schema non è esposto dalle API.
-- Leggono sempre la tabella, non il token: una sospensione vale subito.
create schema accesso;
comment on schema accesso is 'Chi sta chiedendo e che cosa può fare: usato dalle regole di accesso e dalle funzioni';
grant usage on schema accesso to authenticated;

create function accesso.attivo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.utenti where id = (select auth.uid()) and not sospeso)
$$;

create function accesso.squadra() returns int
language sql stable security definer set search_path = '' as $$
  select squadra from public.utenti where id = (select auth.uid()) and not sospeso
$$;
comment on function accesso.squadra is 'La squadra di chi chiede; vuota se non ne ha o se è sospeso';

create function accesso.triumvirato() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.utenti where id = (select auth.uid()) and triumvirato and not sospeso)
$$;

create function accesso.admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.utenti where id = (select auth.uid()) and admin and not sospeso)
$$;

-- Da chiamare all'inizio di ogni funzione che modifica dati.
create function accesso.richiedi_squadra(p_squadra int) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if accesso.squadra() is distinct from p_squadra or p_squadra is null then
    raise exception 'Puoi agire solo per la tua squadra' using errcode = '42501';
  end if;
end $$;

create function accesso.richiedi_triumvirato() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not accesso.triumvirato() then
    raise exception 'Questa operazione spetta al Triumvirato' using errcode = '42501';
  end if;
end $$;

create function accesso.richiedi_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not accesso.admin() then
    raise exception 'Questa operazione spetta all''admin' using errcode = '42501';
  end if;
end $$;

grant execute on all functions in schema accesso to authenticated;

-- Lettura
grant select on public.stagioni, public.parametri_definizioni, public.parametri,
  public.squadre, public.squadre_nomi, public.utenti to authenticated;

create policy lettura on public.stagioni for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.parametri_definizioni for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.parametri for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.squadre for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.squadre_nomi for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.utenti for select to authenticated using ((select accesso.attivo()));
