-- Movimenti in crediti (attività 3.2). Il saldo di una squadra è la somma dei suoi movimenti.
-- Un movimento non si cambia e non si cancella: un errore si corregge con un movimento contrario.

create table public.movimenti (
  id bigint generated always as identity primary key,
  stagione int not null references public.stagioni,
  squadra int not null references public.squadre,
  data date not null,
  causale text not null check (causale in (
    'residuo', 'trattativa', 'asta', 'svincolo', 'conferma', 'contratto', 'nba',
    'gol', 'dirigenza', 'coppa', 'ulmi', 'multa', 'gettoni', 'rettifica'
  )),
  descrizione text not null check (descrizione = btrim(descrizione) and descrizione <> ''),
  importo int not null check (importo <> 0),
  operazione text check (operazione = btrim(operazione) and operazione <> ''),
  corregge bigint unique references public.movimenti,
  autore uuid references public.utenti,
  creato_il timestamptz not null default now()
);
comment on column public.movimenti.data is 'Il giorno in cui i crediti contano, non quello in cui è stato scritto';
comment on column public.movimenti.importo is 'Crediti: positivo se entrano, negativo se escono';
comment on column public.movimenti.operazione is 'Codice dell''operazione collegata, per esempio la trattativa';
comment on column public.movimenti.corregge is 'Il movimento che questo annulla';
comment on column public.movimenti.autore is 'Vuoto per i dati iniziali';
create index movimenti_squadra on public.movimenti (squadra, stagione);
create index movimenti_stagione on public.movimenti (stagione);
create index movimenti_autore on public.movimenti (autore);
create index movimenti_operazione on public.movimenti (operazione);
alter table public.movimenti enable row level security;

create function interno.movimento_intoccabile() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Un movimento non si modifica e non si cancella: si corregge con un movimento contrario';
end $$;
create trigger intoccabile before update or delete on public.movimenti
  for each row execute function interno.movimento_intoccabile();
create trigger non_svuotabile before truncate on public.movimenti
  for each statement execute function interno.movimento_intoccabile();

create trigger registra after insert or update or delete on public.movimenti
  for each row execute function interno.registra();

-- Scrive il movimento contrario. I permessi li controlla chi la chiama.
create function interno.annulla_movimento(p_movimento bigint, p_motivo text) returns bigint
language plpgsql set search_path = '' as $$
declare
  m public.movimenti;
  v_id bigint;
begin
  if coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Scrivi il motivo della correzione';
  end if;
  select * into m from public.movimenti where id = p_movimento;
  if not found then
    raise exception 'Movimento inesistente';
  end if;
  if m.corregge is not null then
    raise exception 'È già una correzione: non si può correggere';
  end if;
  insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, corregge, autore)
  values (m.stagione, m.squadra, m.data, m.causale, 'Correzione: ' || btrim(p_motivo), -m.importo,
    m.operazione, m.id, (select auth.uid()))
  on conflict (corregge) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'Questo movimento è già stato corretto';
  end if;
  return v_id;
end $$;

create function public.movimento_correggi(p_movimento bigint, p_motivo text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare m public.movimenti;
begin
  perform accesso.richiedi_triumvirato();
  select * into m from public.movimenti where id = p_movimento;
  if m.squadra = accesso.squadra() then
    raise exception 'È un movimento della tua squadra: deve correggerlo un altro membro del Triumvirato';
  end if;
  -- Ogni trattativa ha un movimento per squadra: vanno corretti insieme (attività 5.6).
  if m.causale = 'trattativa' then
    raise exception 'I crediti di una trattativa si correggono dalla trattativa';
  end if;
  return interno.annulla_movimento(p_movimento, p_motivo);
end $$;
grant execute on function public.movimento_correggi(bigint, text) to authenticated;

create view public.saldi with (security_invoker = true) as
  select stagione, squadra, causale, sum(importo)::int as importo
  from public.movimenti
  group by stagione, squadra, causale;
comment on view public.saldi is 'Il saldo di una squadra è la somma delle sue causali';

grant select on public.movimenti, public.saldi to authenticated;
create policy lettura on public.movimenti for select to authenticated using ((select accesso.attivo()));
