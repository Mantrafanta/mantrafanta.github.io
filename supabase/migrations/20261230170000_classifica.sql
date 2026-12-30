-- Caricamento della classifica di Leghe (attività 4.5). Riservato all'admin, tutto o niente.
-- I numeri non producono crediti: li conferma il Triumvirato con i dati di fine stagione (attività 7.2).

create table public.classifiche (
  caricamento int not null references public.caricamenti,
  stagione int not null references public.stagioni,
  momento text not null check (momento in ('gennaio', 'giugno')),
  squadra int not null references public.squadre,
  posizione int not null check (posizione > 0),
  giocate int not null check (giocate > 0),
  vinte int not null check (vinte >= 0),
  pareggiate int not null check (pareggiate >= 0),
  perse int not null check (perse >= 0),
  gol int not null check (gol >= 0),
  primary key (caricamento, squadra),
  unique (caricamento, posizione),
  check (vinte + pareggiate + perse = giocate)
);
comment on table public.classifiche is 'Per ogni momento conta l''ultimo caricamento';
comment on column public.classifiche.gol is 'Totale dall''inizio della stagione';
create index classifiche_squadra on public.classifiche (squadra);
create index classifiche_stagione on public.classifiche (stagione, momento);
alter table public.classifiche enable row level security;
create trigger registra after insert or update or delete on public.classifiche
  for each row execute function interno.registra();
grant select on public.classifiche to authenticated;
create policy lettura on public.classifiche for select to authenticated
  using ((select accesso.admin()) or (select accesso.triumvirato()));

-- p_squadre: [{"squadra", "posizione", "giocate", "vinte", "pareggiate", "perse", "gol"}]
create function public.classifica_importa(p_file text, p_impronta text, p_momento text, p_squadre jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_id int;
  v_stagione int;
  v_giornate int;
  v_squadre int := (select count(*) from public.squadre);
  t record;
  r record;
begin
  perform accesso.richiedi_admin();
  if p_momento is null or p_momento not in ('gennaio', 'giugno') then
    raise exception 'Scegli se è la classifica di gennaio o di giugno';
  end if;
  select anno into v_stagione from public.stagioni where stato = 'in_corso';
  if not found then
    raise exception 'Nessuna stagione è in corso';
  end if;
  lock table public.classifiche in share row exclusive mode;

  insert into public.caricamenti (tipo, file, impronta, autore)
    values ('classifica', btrim(p_file), p_impronta, (select auth.uid())) returning id into v_id;
  perform set_config('interno.motivo', 'Caricamento ' || v_id, true);
  insert into public.classifiche (caricamento, stagione, momento, squadra, posizione, giocate, vinte, pareggiate, perse, gol)
  select v_id, v_stagione, p_momento, squadra, posizione, giocate, vinte, pareggiate, perse, gol
  from jsonb_to_recordset(p_squadre) as x (squadra int, posizione int, giocate int, vinte int, pareggiate int, perse int, gol int);

  select count(*) as righe, max(posizione) as ultima, min(giocate) as minimo, max(giocate) as massimo,
    sum(vinte) as vinte, sum(perse) as perse, sum(pareggiate) as pareggiate
  into t from public.classifiche where caricamento = v_id;
  if t.righe <> v_squadre or t.ultima <> v_squadre then
    raise exception 'Nella classifica servono tutte le % squadre, con posizioni da 1 a %', v_squadre, v_squadre;
  end if;
  if t.minimo <> t.massimo then
    raise exception 'Le squadre non hanno giocato lo stesso numero di giornate';
  end if;
  if t.vinte <> t.perse or t.pareggiate % 2 <> 0 then
    raise exception 'Vittorie, pareggi e sconfitte delle squadre non tornano tra loro';
  end if;

  v_giornate := interno.parametro(v_stagione, 'giornate');
  if t.massimo > v_giornate then
    raise exception 'Nel file ci sono % giornate, ma il campionato ne ha %', t.massimo, v_giornate;
  end if;
  if p_momento = 'giugno' and t.massimo < v_giornate then
    raise exception 'Il campionato non è finito: % giornate giocate su %', t.massimo, v_giornate;
  end if;

  -- Rispetto all'ultima caricata i numeri possono solo crescere.
  select s.nome into r
  from public.classifiche nuova
  join public.classifiche prima on prima.squadra = nuova.squadra
    and prima.caricamento = (select max(caricamento) from public.classifiche where stagione = v_stagione and caricamento < v_id)
  join public.squadre s on s.id = nuova.squadra
  where nuova.caricamento = v_id and (nuova.giocate < prima.giocate or nuova.gol < prima.gol)
  order by s.nome limit 1;
  if found then
    raise exception 'È più vecchia dell''ultima classifica caricata: % ha meno giornate o meno gol', r.nome;
  end if;
  return v_id;
end $$;
grant execute on function public.classifica_importa(text, text, text, jsonb) to authenticated;
