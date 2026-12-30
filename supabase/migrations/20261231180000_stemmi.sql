-- Lo stemma caricato da una squadra, al posto di quello disegnato dall'app. Come gli allegati, l'immagine sta
-- nel database: il backup la comprende e la vede solo chi ha un accesso attivo. L'app la riduce prima di mandarla.
create table public.stemmi (
  squadra int primary key references public.squadre,
  autore uuid not null references public.utenti,
  -- Cambia a ogni caricamento: dice all'app se la copia che ha sul telefono è ancora buona.
  quando timestamptz not null,
  -- I due colori principali dell'immagine e uno scuro per la scritta: servono per la maglia.
  colori text[] not null check (cardinality(colori) = 3 and array_to_string(colori, '') ~ '^(#[0-9a-f]{6}){3}$')
);
create index stemmi_autore on public.stemmi (autore);
alter table public.stemmi enable row level security;
create policy lettura on public.stemmi for select to authenticated using ((select accesso.attivo()));
grant select on public.stemmi to authenticated;
create trigger registra after insert or update or delete on public.stemmi
  for each row execute function interno.registra();

-- A parte, così l'immagine non finisce nel registro.
create table interno.stemmi_immagini (
  squadra int primary key references public.stemmi on delete cascade,
  -- PNG in base64, al massimo 90 KB.
  immagine text not null check (length(immagine) <= 122880 and immagine ~ '^iVBORw0KGgo')
);
alter table interno.stemmi_immagini enable row level security;

create function interno.richiedi_stemma(p_squadra int) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_squadra is null or not (accesso.admin() or accesso.squadra() is not distinct from p_squadra) then
    raise exception 'Questa operazione spetta al presidente della squadra e all''admin' using errcode = '42501';
  end if;
end $$;

create function public.stemma_salva(p_squadra int, p_immagine text, p_colori text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.richiedi_stemma(p_squadra);
  if p_immagine is null or length(p_immagine) > 122880 or p_immagine !~ '^iVBORw0KGgo[A-Za-z0-9+/]+=*$' then
    raise exception 'L''immagine non è valida o è troppo grande';
  end if;
  insert into public.stemmi (squadra, autore, quando, colori) values (p_squadra, auth.uid(), clock_timestamp(), p_colori)
    on conflict (squadra) do update set autore = excluded.autore, quando = excluded.quando, colori = excluded.colori;
  insert into interno.stemmi_immagini (squadra, immagine) values (p_squadra, p_immagine)
    on conflict (squadra) do update set immagine = excluded.immagine;
end $$;

create function public.stemma_leggi(p_squadra int) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not accesso.attivo() then
    raise exception 'Questa operazione spetta a chi ha un accesso attivo' using errcode = '42501';
  end if;
  return (select immagine from interno.stemmi_immagini where squadra = p_squadra);
end $$;

create function public.stemma_togli(p_squadra int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform interno.richiedi_stemma(p_squadra);
  delete from public.stemmi where squadra = p_squadra;
end $$;

grant execute on function public.stemma_salva(int, text, text[]), public.stemma_leggi(int), public.stemma_togli(int)
  to authenticated;
