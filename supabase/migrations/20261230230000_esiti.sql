-- Esiti delle condizioni (attività 5.9). Nel giorno di controllo il Triumvirato scrive che cosa è successo e, se
-- serve, quanti crediti si spostano; poi chiude oppure sceglie quando ricontrollare.

alter table public.trattative add column condizioni_chiuse boolean not null default false
  check (condizioni is not null or not condizioni_chiuse);
comment on column public.trattative.condizioni_chiuse is 'Non c''è più niente da controllare';

create table public.trattative_esiti (
  id int generated always as identity primary key,
  trattativa int not null references public.trattative,
  testo text not null check (testo = btrim(testo) and testo <> ''),
  paga int references public.squadre,
  importo int check (importo > 0),
  ricontrolla_il date,
  autore uuid not null references public.utenti,
  quando timestamptz not null default now(),
  check ((paga is null) = (importo is null))
);
comment on column public.trattative_esiti.ricontrolla_il is 'Vuota se con questo esito le condizioni si chiudono';
create index trattative_esiti_trattativa on public.trattative_esiti (trattativa);
create index trattative_esiti_paga on public.trattative_esiti (paga);
create index trattative_esiti_autore on public.trattative_esiti (autore);
alter table public.trattative_esiti enable row level security;
create trigger registra after insert or update or delete on public.trattative_esiti
  for each row execute function interno.registra();
grant select on public.trattative_esiti to authenticated;
create policy lettura on public.trattative_esiti for select to authenticated using ((select accesso.attivo()));

-- Un esito sbagliato non si cancella: se ne registra un altro, anche dopo la chiusura.
create function public.condizioni_esito(
  p_trattativa int, p_testo text, p_paga int default null, p_importo int default null, p_ricontrolla_il date default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  t public.trattative := interno.trattativa_da_decidere(p_trattativa, 'approvata');
begin
  if t.condizioni is null then
    raise exception 'Questa trattativa non ha condizioni';
  end if;
  if t.effetto_il > v_oggi then
    raise exception 'Questa trattativa non è ancora effettiva';
  end if;
  if coalesce(btrim(p_testo), '') = '' then
    raise exception 'Scrivi che cosa è successo';
  end if;
  if num_nonnulls(p_paga, p_importo) = 1 or p_importo <= 0 or p_paga not in (t.proponente, t.altra) then
    raise exception 'Indica quanti crediti si spostano e quale delle due squadre li paga';
  end if;
  if p_ricontrolla_il <= v_oggi then
    raise exception 'Il prossimo controllo deve essere nel futuro';
  end if;
  perform set_config('interno.motivo', 'Trattativa ' || t.id, true);
  insert into public.trattative_esiti (trattativa, testo, paga, importo, ricontrolla_il, autore)
    values (t.id, btrim(p_testo), p_paga, p_importo, p_ricontrolla_il, (select auth.uid()));
  update public.trattative set condizioni_chiuse = p_ricontrolla_il is null,
    controllo_il = coalesce(p_ricontrolla_il, controllo_il) where id = t.id;
  if p_importo is not null then
    perform interno.movimenti_trattativa(t, case p_paga when t.altra then p_importo else -p_importo end, v_oggi, btrim(p_testo));
  end if;
end $$;
grant execute on function public.condizioni_esito(int, text, int, int, date) to authenticated;
