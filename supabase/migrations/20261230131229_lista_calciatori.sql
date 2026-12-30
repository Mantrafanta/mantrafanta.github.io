-- Caricamento della lista calciatori (attività 4.3). Riservato all'admin, tutto o niente.
-- L'anteprima la prepara l'app; qui si controlla di nuovo ciò che non deve mai succedere.

create table public.caricamenti (
  id int generated always as identity primary key,
  tipo text not null check (tipo in ('lista', 'rose', 'classifica')),
  file text not null check (file = btrim(file) and file <> ''),
  impronta text not null check (impronta ~ '^[0-9a-f]{64}$'),
  autore uuid not null references public.utenti,
  creato_il timestamptz not null default now()
);
comment on table public.caricamenti is 'I file confermati. Le righe cambiate da un caricamento sono nel registro, con lo stesso istante';
comment on column public.caricamenti.impronta is 'SHA-256 del contenuto: serve a riconoscere un file già caricato';
comment on column public.caricamenti.creato_il is 'Uguale a interno.registro.quando per le modifiche di questo caricamento';
create index caricamenti_autore on public.caricamenti (autore);
alter table public.caricamenti enable row level security;
create trigger registra after insert or update or delete on public.caricamenti
  for each row execute function interno.registra();
grant select on public.caricamenti to authenticated;
create policy lettura on public.caricamenti for select to authenticated using ((select accesso.admin()));

-- p_giocatori: [{"id", "nome", "reparto", "ruoli": [], "serie_a", "fvm"}], con il FVM su 1.000 del file;
-- senza "fvm" il giocatore resta nella lista ma il suo FVM non si salva.
-- p_momento: 'giugno' o 'agosto' per salvare anche il FVM con la data p_data; vuoto negli altri casi.
create function public.lista_importa(
  p_file text, p_impronta text, p_giocatori jsonb, p_momento text default null, p_data date default null
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_id int;
  v_percento numeric;
  v_doppio text;
  v_id_lista int[] := array(select (e->>'id')::int from jsonb_array_elements(p_giocatori) e);
begin
  perform accesso.richiedi_admin();
  if coalesce(jsonb_array_length(p_giocatori), 0) = 0 then
    raise exception 'La lista è vuota';
  end if;
  if (p_momento is null) <> (p_data is null) then
    raise exception 'Per salvare il FVM servono il momento e la data';
  end if;
  if p_data > (now() at time zone 'Europe/Rome')::date then
    raise exception 'La data del FVM non può essere nel futuro';
  end if;
  -- Qualche giorno di margine: la data esatta la decide la Lega.
  if p_momento = 'giugno' and extract(month from p_data) not in (6, 7)
    or p_momento = 'agosto' and extract(month from p_data) not in (8, 9) then
    raise exception 'La data non corrisponde al FVM di %', p_momento;
  end if;
  select max(e->>'nome') into v_doppio from jsonb_array_elements(p_giocatori) e
    group by e->>'id' having count(*) > 1 limit 1;
  if found then
    raise exception 'Nella lista % compare due volte', v_doppio;
  end if;
  lock table public.giocatori, public.fotografie in share row exclusive mode;

  insert into public.caricamenti (tipo, file, impronta, autore)
    values ('lista', btrim(p_file), p_impronta, (select auth.uid())) returning id into v_id;
  perform set_config('interno.motivo', 'Caricamento ' || v_id, true);

  insert into public.giocatori (id, nome, reparto, ruoli, serie_a)
  select id, nome, reparto, ruoli, serie_a
  from jsonb_to_recordset(p_giocatori) as x (id int, nome text, reparto text, ruoli text[], serie_a text)
  on conflict (id) do update set nome = excluded.nome, reparto = excluded.reparto,
    ruoli = excluded.ruoli, serie_a = excluded.serie_a
  where (giocatori.nome, giocatori.reparto, giocatori.ruoli, giocatori.serie_a)
    is distinct from (excluded.nome, excluded.reparto, excluded.ruoli, excluded.serie_a);

  -- Chi non è più nella lista resta, anche in rosa, ma senza squadra di Serie A.
  update public.giocatori g set serie_a = null
  where g.serie_a is not null and g.id <> all (v_id_lista);

  if p_momento is not null then
    if exists (select from public.fotografie where data = p_data
      or (momento = p_momento and extract(year from data) = extract(year from p_data))) then
      raise exception 'Il FVM di % % è già salvato, e non si cambia', p_momento, extract(year from p_data);
    end if;
    select valore into strict v_percento from public.parametri p
      join public.stagioni s on s.anno = p.stagione and s.stato = 'in_corso' where p.chiave = 'fvm_percento';
    insert into public.fotografie (data, momento) values (p_data, p_momento);
    insert into public.fvm (fotografia, giocatore, valore)
    select p_data, id, ceil(fvm * v_percento / 100)
    from jsonb_to_recordset(p_giocatori) as x (id int, fvm int)
    where fvm is not null;
  end if;
  return v_id;
end $$;
grant execute on function public.lista_importa(text, text, jsonb, text, date) to authenticated;
