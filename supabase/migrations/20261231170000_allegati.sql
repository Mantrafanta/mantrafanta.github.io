-- Allegati alle trattative (attività 8.7): lo screenshot di WhatsApp. Le immagini stanno nel database, così il
-- backup le comprende e le apre solo chi ha un accesso attivo. L'app le riduce prima di mandarle.
create table public.allegati (
  id int generated always as identity primary key,
  trattativa int not null references public.trattative,
  autore uuid not null references public.utenti,
  quando timestamptz not null default now()
);
create index allegati_trattativa on public.allegati (trattativa);
create index allegati_autore on public.allegati (autore);
alter table public.allegati enable row level security;
create policy lettura on public.allegati for select to authenticated using ((select accesso.attivo()));
grant select on public.allegati to authenticated;
create trigger registra after insert or update or delete on public.allegati
  for each row execute function interno.registra();

-- A parte, così l'immagine non finisce nel registro né negli elenchi.
create table interno.allegati_immagini (
  allegato int primary key references public.allegati on delete cascade,
  -- JPEG in base64, al massimo 300 KB.
  immagine text not null check (length(immagine) <= 409600 and immagine ~ '^/9j/')
);
alter table interno.allegati_immagini enable row level security;

create function public.allegato_aggiungi(p_trattativa int, p_immagine text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  t public.trattative;
  v_id int;
begin
  -- Il blocco sulla trattativa evita che due invii insieme superino il limite.
  select * into t from public.trattative where id = p_trattativa and stato <> 'bozza' for update;
  if t.id is null then
    raise exception 'Questa trattativa non esiste o è ancora una bozza';
  end if;
  if not accesso.triumvirato() and accesso.squadra() is distinct from t.proponente and accesso.squadra() is distinct from t.altra then
    raise exception 'Questa operazione spetta alle due squadre e al Triumvirato' using errcode = '42501';
  end if;
  if (select count(*) from public.allegati where trattativa = t.id) >= 3 then
    raise exception 'Una trattativa può avere al massimo 3 allegati';
  end if;
  if p_immagine is null or length(p_immagine) > 409600 or p_immagine !~ '^/9j/[A-Za-z0-9+/]+=*$' then
    raise exception 'L''immagine non è valida o è troppo grande';
  end if;
  insert into public.allegati (trattativa, autore) values (t.id, auth.uid()) returning id into v_id;
  insert into interno.allegati_immagini (allegato, immagine) values (v_id, p_immagine);
  return v_id;
end $$;

create function public.allegato_leggi(p_allegato int) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not accesso.attivo() then
    raise exception 'Questa operazione spetta a chi ha un accesso attivo' using errcode = '42501';
  end if;
  return (select immagine from interno.allegati_immagini where allegato = p_allegato);
end $$;

create function public.allegato_elimina(p_allegato int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not accesso.attivo() or not (accesso.triumvirato()
    or exists (select from public.allegati where id = p_allegato and autore = auth.uid())) then
    raise exception 'Questa operazione spetta a chi ha aggiunto l''allegato e al Triumvirato' using errcode = '42501';
  end if;
  delete from public.allegati where id = p_allegato;
end $$;

grant execute on function public.allegato_aggiungi(int, text), public.allegato_leggi(int), public.allegato_elimina(int)
  to authenticated;
