-- Inviti e nuovi link per la password (attività 2.3).
-- Il codice sta solo nel link: qui se ne conserva l'impronta, quindi chi legge
-- la tabella o un backup non può usarlo.

create table interno.inviti (
  id bigint generated always as identity primary key,
  impronta text not null unique,
  nome text not null check (nome = btrim(nome) and nome <> ''),
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  squadra int references public.squadre,
  triumvirato boolean not null default false,
  admin boolean not null default false,
  utente uuid references auth.users,
  creato_da uuid references public.utenti,
  creato_il timestamptz not null default now(),
  scade_il timestamptz not null,
  usato_il timestamptz,
  annullato_il timestamptz
);
comment on column interno.inviti.utente is 'Vuoto per un nuovo accesso; pieno per un link che cambia solo la password';
create index inviti_squadra on interno.inviti (squadra);
create index inviti_utente on interno.inviti (utente);
create index inviti_creato_da on interno.inviti (creato_da);
alter table interno.inviti enable row level security;

create function interno.impronta(p_codice text) returns text
language sql immutable strict set search_path = '' as $$
  select encode(extensions.digest(p_codice, 'sha256'), 'hex')
$$;

-- Restituisce il codice da mettere nel link: è l'unico momento in cui si vede.
create function interno.crea_invito(
  p_nome text, p_email text, p_squadra int, p_triumvirato boolean, p_admin boolean, p_creato_da uuid
) returns text
language plpgsql set search_path = '' as $$
declare
  v_codice text := encode(extensions.gen_random_bytes(24), 'hex');
  v_email text := lower(btrim(p_email));
begin
  if exists (select from auth.users where email = v_email) then
    raise exception 'Esiste già un accesso con questa email';
  end if;
  if exists (select from public.utenti where squadra = p_squadra) then
    raise exception 'Questa squadra ha già un presidente';
  end if;
  -- Un invito nuovo sostituisce quelli ancora aperti per la stessa persona o squadra.
  update interno.inviti set annullato_il = now()
    where usato_il is null and annullato_il is null and utente is null
      and (email = v_email or squadra = p_squadra);
  insert into interno.inviti (impronta, nome, email, squadra, triumvirato, admin, creato_da, scade_il)
  values (interno.impronta(v_codice), btrim(p_nome), v_email, p_squadra, p_triumvirato, p_admin, p_creato_da,
    now() + interval '7 days');
  return v_codice;
end $$;

create function interno.crea_link_password(p_utente uuid, p_creato_da uuid) returns text
language plpgsql set search_path = '' as $$
declare v_codice text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  update interno.inviti set annullato_il = now()
    where utente = p_utente and usato_il is null and annullato_il is null;
  insert into interno.inviti (impronta, nome, email, squadra, utente, creato_da, scade_il)
  select interno.impronta(v_codice), u.nome, a.email, u.squadra, u.id, p_creato_da, now() + interval '2 days'
  from public.utenti u join auth.users a on a.id = u.id
  where u.id = p_utente and not u.sospeso;
  if not found then
    raise exception 'Utente inesistente o sospeso';
  end if;
  return v_codice;
end $$;

-- Le funzioni che seguono le usa solo la funzione "invito" del server, con la chiave segreta.

create function public.invito_leggi(p_codice text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when i.usato_il is not null then jsonb_build_object('stato', 'usato')
      when i.annullato_il is not null then jsonb_build_object('stato', 'annullato')
      when i.scade_il <= now() then jsonb_build_object('stato', 'scaduto')
      else jsonb_build_object('stato', 'valido', 'nome', i.nome, 'email', i.email,
        'squadra', s.nome, 'nuovo', i.utente is null)
    end
    from interno.inviti i left join public.squadre s on s.id = i.squadra
    where i.impronta = interno.impronta(p_codice)
  ), jsonb_build_object('stato', 'sconosciuto'))
$$;

-- Segna l'invito come usato prima di toccare l'accesso: due richieste insieme non passano.
create function public.invito_prendi(p_codice text) returns jsonb
language sql security definer set search_path = '' as $$
  update interno.inviti set usato_il = now()
  where impronta = interno.impronta(p_codice)
    and usato_il is null and annullato_il is null and scade_il > now()
  returning jsonb_build_object('id', id, 'email', email, 'utente', utente)
$$;

-- Se l'attivazione non riesce, il link torna valido.
create function public.invito_libera(p_invito bigint) returns void
language sql security definer set search_path = '' as $$
  update interno.inviti set usato_il = null where id = p_invito
$$;

create function public.invito_completa(p_invito bigint, p_utente uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i interno.inviti;
begin
  select * into strict i from interno.inviti where id = p_invito and usato_il is not null for update;
  if i.utente is null then
    insert into public.utenti (id, nome, squadra, triumvirato, admin)
    values (p_utente, i.nome, i.squadra, i.triumvirato, i.admin);
  elsif i.utente = p_utente then
    -- Password cambiata: gli altri dispositivi devono rifare l'accesso.
    delete from auth.sessions where user_id = p_utente;
  else
    raise exception 'L''invito è di un altro utente';
  end if;
end $$;

grant execute on function public.invito_leggi(text), public.invito_prendi(text),
  public.invito_libera(bigint), public.invito_completa(bigint, uuid) to service_role;
