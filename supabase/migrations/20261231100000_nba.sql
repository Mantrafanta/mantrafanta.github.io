-- NBA (attività 7.3, regolamento 9.3). Riporta il valore della Lega a 7.000: rose più crediti letti su Leghe a giugno.

create table public.nba (
  stagione int not null references public.stagioni,
  squadra int not null references public.squadre,
  posizione int not null,
  valore_rosa int not null,
  crediti int not null,
  base int not null,
  quota int not null,
  importo int not null generated always as (base + quota) stored,
  autore uuid not null references public.utenti,
  confermato_il timestamptz not null default now(),
  primary key (stagione, squadra)
);
comment on table public.nba is 'Il calcolo confermato, com''era in quel momento. La stagione è quella appena finita';
comment on column public.nba.base is 'Dalla tabella del regolamento, secondo la posizione';
comment on column public.nba.quota is 'Uguale per tutti, per arrivare esattamente all''obiettivo; ciò che avanza va uno a testa partendo dall''ultima';
create index nba_squadra on public.nba (squadra);
create index nba_autore on public.nba (autore);
alter table public.nba enable row level security;
create trigger registra after insert or update or delete on public.nba
  for each row execute function interno.registra();
grant select on public.nba to authenticated;
create policy lettura on public.nba for select to authenticated using ((select accesso.attivo()));

-- Quanto vale ogni giocatore a giugno (specifiche 5.1): sotto contratto e U21 al FVM di giugno, gli altri al prezzo.
-- È U21 chi lo sarà il giorno della prossima asta; se non ha ancora una data, si conta il 31 agosto.
create function interno.valori_giugno(p_stagione int, p_giorno date) returns table (
  squadra int, giocatore int, nome text, valore int, come text, manca_fvm boolean
)
language sql stable set search_path = '' as $$
  select t.squadra, g.id, g.nome, case when x.come = 'prezzo' then t.prezzo else coalesce(f.valore, t.prezzo) end, x.come,
    x.come <> 'prezzo' and f.valore is null
  from public.tesseramenti t
  join public.giocatori g on g.id = t.giocatore
  cross join lateral (
    select case
      -- Un contratto che scade il 30 giugno a giugno vale ancora.
      when exists (select from public.contratti c where c.tesseramento = t.id
        and least(p_giorno, make_date(p_stagione + 1, 6, 30)) between coalesce(c.dal, '-infinity') and c.al) then 'contratto'
      when (g.nato_il + make_interval(years => interno.parametro(p_stagione, 'u21_eta')::int))::date
        > coalesce((select asta_il from public.stagioni where anno = p_stagione + 1), make_date(p_stagione + 1, 8, 31)) then 'u21'
      else 'prezzo'
    end as come
  ) x
  left join public.fvm f on f.giocatore = g.id
    and f.fotografia = (select data from public.fotografie where momento = 'giugno' and extract(year from data) = p_stagione + 1)
  where p_giorno >= coalesce(t.dal, '-infinity') and p_giorno < coalesce(t.al, 'infinity')
$$;

-- Solo l'aritmetica, per provarla con gli esempi delle specifiche. p_totale: valore della Lega prima dell'NBA.
create function interno.nba_quote(p_totale int, p_obiettivo int, p_stacco int, p_squadre int) returns table (posizione int, base int, quota int)
language sql immutable set search_path = '' as $$
  with d as (select p_obiettivo - p_totale as differenza),
  b as (
    select n as posizione, case when differenza > 0 then p_stacco * n when differenza < 0 then -p_stacco * (p_squadre + 1 - n) else 0 end as base, differenza
    from d, generate_series(1, p_squadre) n
  ),
  r as (select b.*, differenza - sum(b.base) over ()::int as resto from b)
  select r.posizione, r.base,
    floor(resto::numeric / p_squadre)::int
      + case when posizione > p_squadre - (resto - floor(resto::numeric / p_squadre) * p_squadre) then 1 else 0 end
  from r order by r.posizione
$$;

-- Che cosa manca prima di poter calcolare l'NBA; vuoto se c'è tutto.
create function interno.nba_manca(p_stagione int) returns text
language plpgsql stable set search_path = '' as $$
declare v_salvati timestamptz := (select min(salvati_il) from public.crediti_leghe where stagione = p_stagione and momento = 'giugno');
begin
  if not exists (select from public.dati_leghe where stagione = p_stagione and momento = 'giugno') then
    return 'Prima l''admin conferma i dati di fine stagione';
  elsif not exists (select from public.fotografie where momento = 'giugno' and extract(year from data) = p_stagione + 1) then
    return 'Manca il FVM di giugno: l''admin deve caricare la lista calciatori';
  elsif v_salvati is null then
    return 'Mancano i crediti residui di giugno, da leggere su Leghe';
  elsif exists (select from public.movimenti where creato_il > v_salvati and data <= interno.oggi() and causale <> 'nba')
      or exists (select from public.caricamenti where tipo = 'rose' and greatest(creato_il, annullato_il) > v_salvati) then
    return 'Rose o crediti sono cambiati dopo la lettura di giugno: controlla i saldi su Leghe e salvali di nuovo';
  end if;
  return null;
end $$;

create function interno.nba_calcola(p_stagione int) returns table (
  squadra int, posizione int, valore_rosa int, crediti int, base int, quota int
)
language sql stable set search_path = '' as $$
  with v as (
    select d.squadra, d.posizione, c.crediti,
      coalesce((select sum(x.valore) from interno.valori_giugno(p_stagione, c.letti_il) x where x.squadra = d.squadra), 0)::int as valore_rosa
    from public.dati_leghe d
    join public.crediti_leghe c on c.stagione = d.stagione and c.momento = d.momento and c.squadra = d.squadra
    where d.stagione = p_stagione and d.momento = 'giugno'
  )
  select v.squadra, v.posizione, v.valore_rosa, v.crediti, q.base, q.quota
  from v join interno.nba_quote(
    (select sum(v.valore_rosa + v.crediti)::int from v),
    interno.parametro(p_stagione, 'nba_obiettivo')::int, interno.parametro(p_stagione, 'nba_stacco')::int,
    (select count(*)::int from v)) q on q.posizione = v.posizione
$$;

-- {"manca", "righe": [...], "senza_fvm": [nomi]}
create function public.nba_anteprima() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
  v_manca text;
begin
  perform accesso.richiedi_triumvirato();
  v_manca := interno.nba_manca(v_stagione);
  if v_manca is not null then
    return jsonb_build_object('manca', v_manca, 'righe', '[]'::jsonb, 'senza_fvm', '[]'::jsonb);
  end if;
  return jsonb_build_object('manca', null,
    'righe', (select jsonb_agg(to_jsonb(x) || jsonb_build_object('importo', x.base + x.quota) order by x.posizione) from interno.nba_calcola(v_stagione) x),
    'senza_fvm', (select coalesce(jsonb_agg(x.nome order by x.nome), '[]') from interno.valori_giugno(v_stagione,
      (select min(letti_il) from public.crediti_leghe where stagione = v_stagione and momento = 'giugno')) x where x.manca_fvm));
end $$;
grant execute on function public.nba_anteprima() to authenticated;

-- p_importi: [{"squadra", "importo"}], quelli visti nell'anteprima. Si conferma solo ciò che si è visto.
create function public.nba_conferma(p_importi jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
  v_manca text;
begin
  perform accesso.richiedi_triumvirato();
  lock table public.nba, public.dati_leghe, public.crediti_leghe, public.movimenti, public.tesseramenti in share row exclusive mode;
  if exists (select from public.nba where stagione = v_stagione) then
    raise exception 'L''NBA di questa stagione è già confermato';
  end if;
  v_manca := interno.nba_manca(v_stagione);
  if v_manca is not null then
    raise exception '%', v_manca;
  end if;
  insert into public.nba (stagione, squadra, posizione, valore_rosa, crediti, base, quota, autore)
    select v_stagione, squadra, posizione, valore_rosa, crediti, base, quota, (select auth.uid()) from interno.nba_calcola(v_stagione);
  if exists (select from public.nba n left join jsonb_to_recordset(p_importi) as x (squadra int, importo int) on x.squadra = n.squadra
      where n.stagione = v_stagione and x.importo is distinct from n.importo) then
    raise exception 'I dati sono cambiati: ricarica la pagina e controlla di nuovo gli importi';
  end if;
  insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, autore)
    select v_stagione, squadra, interno.oggi(), 'nba', format('NBA, %sª classificata', posizione), importo, 'NBA ' || v_stagione, (select auth.uid())
    from public.nba where stagione = v_stagione and importo <> 0;
end $$;
grant execute on function public.nba_conferma(jsonb) to authenticated;

create function public.nba_annulla(p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
begin
  perform accesso.richiedi_triumvirato();
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'Scrivi il motivo';
  end if;
  lock table public.nba, public.movimenti in share row exclusive mode;
  perform set_config('interno.motivo', btrim(p_motivo), true);
  delete from public.nba where stagione = v_stagione;
  if not found then
    raise exception 'L''NBA non è confermato: ricarica la pagina';
  end if;
  perform interno.annulla_operazione('NBA ' || v_stagione, p_motivo);
end $$;
grant execute on function public.nba_annulla(text) to authenticated;

-- Dopo l'NBA i numeri da cui nasce non si toccano più.
create function interno.fermi_dopo_nba() returns trigger
language plpgsql set search_path = '' as $$
declare r record := case when tg_op = 'DELETE' then old else new end;
begin
  if r.momento = 'giugno' and exists (select from public.nba where stagione = r.stagione) then
    raise exception 'L''NBA è già confermato con questi numeri: per cambiarli va prima annullato';
  end if;
  return r;
end $$;
create trigger fermi_dopo_nba before insert or update or delete on public.dati_leghe
  for each row execute function interno.fermi_dopo_nba();
create trigger fermi_dopo_nba before insert or update or delete on public.crediti_leghe
  for each row execute function interno.fermi_dopo_nba();
