-- Percorso di una trattativa e ritiro della propria proposta (attività 5.5).

create table public.trattative_passaggi (
  id int generated always as identity primary key,
  trattativa int not null references public.trattative on delete cascade,
  stato text not null check (stato in ('proposta', 'approvata', 'respinta', 'annullata')),
  autore uuid references public.utenti,
  quando timestamptz not null default now()
);
comment on table public.trattative_passaggi is 'Chi ha portato la trattativa in ogni stato, e quando. Si scrive da sola';
create index trattative_passaggi_trattativa on public.trattative_passaggi (trattativa);
create index trattative_passaggi_autore on public.trattative_passaggi (autore);
alter table public.trattative_passaggi enable row level security;
create trigger registra after insert or update or delete on public.trattative_passaggi
  for each row execute function interno.registra();

grant select on public.trattative_passaggi to authenticated;
-- Vale la regola della trattativa.
create policy lettura on public.trattative_passaggi for select to authenticated
  using ((select accesso.attivo()) and exists (select from public.trattative t where t.id = trattativa));

insert into public.trattative_passaggi (trattativa, stato, autore, quando)
  select id, 'proposta', autore, proposta_il from public.trattative where stato <> 'bozza';

create function interno.segna_passaggio() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.trattative_passaggi (trattativa, stato, autore) values (new.id, new.stato, (select auth.uid()));
  return null;
end $$;
create trigger segna_passaggio after update of stato on public.trattative
  for each row when (new.stato <> old.stato) execute function interno.segna_passaggio();

-- Anche a mercato chiuso. Con p_correggi lo stesso accordo torna in una bozza nuova, di cui restituisce il numero:
-- la proposta che gli altri hanno già visto resta com'era, annullata.
create function public.trattativa_ritira(p_trattativa int, p_correggi boolean default false) returns int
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
  end if;
  return v_id;
end $$;
grant execute on function public.trattativa_ritira(int, boolean) to authenticated;
