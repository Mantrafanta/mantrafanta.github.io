-- Gestione di utenti, ruoli e inviti (attività 2.4). Tutto riservato all'admin.

-- Un'unica lettura per la pagina. Email e ultimo accesso li vede solo l'admin.
create function public.accessi_elenco() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform accesso.richiedi_admin();
  return jsonb_build_object(
    'utenti', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', u.id, 'nome', u.nome, 'email', a.email, 'squadra', u.squadra,
        'triumvirato', u.triumvirato, 'admin', u.admin, 'sospeso', u.sospeso,
        -- Chi resta collegato non rifà il login: conta anche l'ultimo rinnovo della sessione.
        'ultimo_accesso', greatest(a.last_sign_in_at, (
          select max(s.refreshed_at) at time zone 'utc' from auth.sessions s where s.user_id = u.id))
      ) order by u.sospeso, u.nome), '[]')
      from public.utenti u join auth.users a on a.id = u.id
    ),
    'inviti', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'nome', i.nome, 'email', i.email, 'squadra', i.squadra,
        'triumvirato', i.triumvirato, 'admin', i.admin, 'scade_il', i.scade_il, 'scaduto', i.scade_il <= now()
      ) order by i.nome), '[]')
      from interno.inviti i
      where i.utente is null and i.usato_il is null and i.annullato_il is null
    )
  );
end $$;

create function public.invito_crea(p_nome text, p_email text, p_squadra int, p_triumvirato boolean, p_admin boolean)
returns text language plpgsql security definer set search_path = '' as $$
begin
  perform accesso.richiedi_admin();
  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Scrivi il nome';
  end if;
  if coalesce(btrim(p_email), '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'L''email non è valida';
  end if;
  return interno.crea_invito(p_nome, p_email, p_squadra, p_triumvirato, p_admin, (select auth.uid()));
end $$;

-- Il codice di prima non si può rileggere: se ne crea uno nuovo e il vecchio non vale più.
create function public.invito_rinnova(p_invito bigint) returns text
language plpgsql security definer set search_path = '' as $$
declare i interno.inviti;
begin
  perform accesso.richiedi_admin();
  select * into i from interno.inviti
    where id = p_invito and utente is null and usato_il is null and annullato_il is null;
  if not found then
    raise exception 'Questo invito non è più aperto';
  end if;
  return interno.crea_invito(i.nome, i.email, i.squadra, i.triumvirato, i.admin, (select auth.uid()));
end $$;

create function public.invito_annulla(p_invito bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform accesso.richiedi_admin();
  update interno.inviti set annullato_il = now()
    where id = p_invito and utente is null and usato_il is null and annullato_il is null;
  if not found then
    raise exception 'Questo invito non è più aperto';
  end if;
end $$;

create function public.utente_link_password(p_utente uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform accesso.richiedi_admin();
  return interno.crea_link_password(p_utente, (select auth.uid()));
end $$;

create function public.utente_modifica(
  p_utente uuid, p_nome text, p_squadra int, p_triumvirato boolean, p_admin boolean, p_sospeso boolean
) returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Una modifica alla volta: due admin che si tolgono il ruolo insieme non devono restare in zero.
  lock table public.utenti in share row exclusive mode;
  perform accesso.richiedi_admin();
  if coalesce(btrim(p_nome), '') = '' then
    raise exception 'Scrivi il nome';
  end if;
  if exists (select from public.utenti where squadra = p_squadra and id <> p_utente) then
    raise exception 'Questa squadra ha già un presidente';
  end if;
  update public.utenti set nome = btrim(p_nome), squadra = p_squadra, triumvirato = p_triumvirato,
    admin = p_admin, sospeso = p_sospeso
    where id = p_utente;
  if not found then
    raise exception 'Utente inesistente';
  end if;
  if not exists (select from public.utenti where admin and not sospeso) then
    raise exception 'Deve restare almeno un admin attivo';
  end if;
end $$;

grant execute on function public.accessi_elenco(), public.invito_crea(text, text, int, boolean, boolean),
  public.invito_rinnova(bigint), public.invito_annulla(bigint), public.utente_link_password(uuid),
  public.utente_modifica(uuid, text, int, boolean, boolean, boolean) to authenticated;
