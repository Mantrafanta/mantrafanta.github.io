-- FPF e fattore casa (attività 7.4, regolamento 16). L'FPF di un'estate parte dai crediti letti su Leghe dopo il mercato
-- di gennaio e somma ciò che è entrato e uscito fino all'asta. Decide il fattore casa della stagione che comincia.

create table public.fpf (
  stagione int not null references public.stagioni,
  squadra int not null references public.squadre,
  residuo int not null,
  movimenti bigint[] not null,
  totale int not null,
  prima numeric(3, 1) not null,
  dopo numeric(3, 1) not null,
  dal date not null,
  al date not null,
  autore uuid not null references public.utenti,
  confermato_il timestamptz not null default now(),
  primary key (stagione, squadra)
);
comment on table public.fpf is 'Il calcolo confermato. La stagione è quella che comincia, dove vale il fattore casa';
comment on column public.fpf.residuo is 'Crediti letti su Leghe dopo il mercato di gennaio';
comment on column public.fpf.movimenti is 'I movimenti contati: non cambiano mai, quindi basta sapere quali sono';
comment on column public.fpf.prima is 'Fattore casa della stagione precedente; nel 2026/27 tutti partono da 0';
create index fpf_squadra on public.fpf (squadra);
create index fpf_autore on public.fpf (autore);
alter table public.fpf enable row level security;
create trigger registra after insert or update or delete on public.fpf
  for each row execute function interno.registra();
grant select on public.fpf to authenticated;
create policy lettura on public.fpf for select to authenticated using ((select accesso.attivo()));

-- In quale voce dell'FPF conta un movimento; vuoto se non conta. Della dirigenza conta solo il malus di giugno: il bonus
-- chiesto prima dell'asta no, e nemmeno ciò che si spende per l'asta e per le conferme.
create function interno.fpf_voce(p_causale text, p_operazione text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_causale in ('nba', 'gol', 'trattativa', 'gettoni') then p_causale
    when p_causale in ('coppa', 'ulmi') then 'coppe'
    when p_causale in ('multa', 'rettifica') then 'altro'
    when p_causale = 'dirigenza' and p_operazione like 'Dati giugno %' then 'dirigenza'
  end
$$;

create function interno.fattore_casa(p_stagione int, p_prima numeric, p_fpf int) returns numeric
language sql stable set search_path = '' as $$
  select greatest(interno.parametro(p_stagione, 'fattore_casa_min'), least(interno.parametro(p_stagione, 'fattore_casa_max'),
    p_prima + interno.parametro(p_stagione, 'fattore_casa_variazione') * case
      when p_fpf < interno.parametro(p_stagione, 'fpf_soglia_minima') then -1
      when p_fpf >= interno.parametro(p_stagione, 'fpf_soglia_massima') then 1
      else 0 end))
$$;

-- La stagione che finisce con l'FPF da guardare: quella in corso, oppure la precedente finché il suo FPF
-- non è confermato o finché non si leggono i crediti del gennaio dopo.
create function interno.fpf_stagione() returns int
language sql stable set search_path = '' as $$
  select coalesce((select max(n.stagione) from public.nba n where n.stagione < s.anno and (
      not exists (select from public.fpf where stagione = n.stagione + 1)
      or not exists (select from public.crediti_leghe where stagione = s.anno and momento = 'gennaio'))), s.anno)
  from public.stagioni s where s.stato = 'in_corso'
$$;

create function interno.fpf_periodo(p_stagione int, out dal date, out al date)
language sql stable set search_path = '' as $$
  select
    coalesce((select max(letti_il) from public.crediti_leghe where stagione = p_stagione and momento = 'gennaio'), make_date(p_stagione + 1, 1, 31)),
    coalesce((select asta_il from public.stagioni where anno = p_stagione + 1), make_date(p_stagione + 1, 8, 31))
$$;

create function interno.fpf_manca(p_stagione int) returns text[]
language sql stable set search_path = '' as $$
  select array_remove(array[
    case when not exists (select from public.crediti_leghe where stagione = p_stagione and momento = 'gennaio')
      then 'Mancano i crediti residui di gennaio, da leggere su Leghe' end,
    case when not exists (select from public.nba where stagione = p_stagione) then 'L''NBA non è ancora confermato' end,
    case when a.asta_il is null then 'La prossima asta non ha ancora una data'
      when interno.oggi() <= a.asta_il then 'Si conferma dopo l''asta del ' || to_char(a.asta_il, 'DD/MM/YYYY') end
  ], null)
  from (select (select asta_il from public.stagioni where anno = p_stagione + 1) as asta_il) a
$$;

create function interno.fpf_calcola(p_stagione int) returns table (
  squadra int, residuo int, movimenti bigint[], totale int, prima numeric, dopo numeric
)
language sql stable set search_path = '' as $$
  select x.*, interno.fattore_casa(p_stagione, x.prima, x.totale) from (
    select q.id, coalesce(c.crediti, 0), m.movimenti, coalesce(c.crediti, 0) + m.somma,
      coalesce((select f.dopo from public.fpf f where f.stagione = p_stagione and f.squadra = q.id), 0)
    from public.squadre q
    left join public.crediti_leghe c on c.squadra = q.id and c.stagione = p_stagione and c.momento = 'gennaio'
    cross join lateral (
      select coalesce(array_agg(m.id order by m.id), '{}') as movimenti, coalesce(sum(m.importo), 0)::int as somma
      from public.movimenti m, interno.fpf_periodo(p_stagione) p
      where m.squadra = q.id and m.data > p.dal and m.data <= p.al and interno.fpf_voce(m.causale, m.operazione) is not null
    ) m
  ) x (squadra, residuo, movimenti, totale, prima)
$$;

-- {"stagione", "dal", "al", "manca": [testi], "confermato", "righe": [{"squadra", "voci", "totale", "prima", "dopo"}],
-- "movimenti": {id: voce}}. Lo vedono tutti, anche prima della conferma.
create function public.fpf_leggi() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_stagione int := interno.fpf_stagione();
  v_confermato boolean := exists (select from public.fpf where stagione = v_stagione + 1);
  v_periodo record;
begin
  if not accesso.attivo() then
    raise exception 'Questa operazione spetta a chi ha un accesso attivo' using errcode = '42501';
  end if;
  if v_confermato then
    select min(f.dal) as dal, min(f.al) as al into v_periodo from public.fpf f where stagione = v_stagione + 1;
  else
    select * into v_periodo from interno.fpf_periodo(v_stagione);
  end if;
  return (
    with righe as (
      select f.squadra, f.residuo, f.movimenti, f.totale, f.prima, f.dopo from public.fpf f where f.stagione = v_stagione + 1
      union all
      select * from interno.fpf_calcola(v_stagione) where not v_confermato
    ),
    contati as (
      select r.squadra, m.id, m.importo, interno.fpf_voce(m.causale, m.operazione) as voce
      from righe r join public.movimenti m on m.id = any (r.movimenti)
    )
    select jsonb_build_object('stagione', v_stagione, 'dal', v_periodo.dal, 'al', v_periodo.al, 'confermato', v_confermato,
      'manca', case when v_confermato then '[]' else to_jsonb(interno.fpf_manca(v_stagione)) end,
      'righe', (select jsonb_agg(jsonb_build_object('squadra', r.squadra, 'totale', r.totale, 'prima', r.prima, 'dopo', r.dopo,
          'voci', jsonb_build_object('residuo', r.residuo) || coalesce((select jsonb_object_agg(v.voce, v.somma)
            from (select c.voce, sum(c.importo)::int as somma from contati c where c.squadra = r.squadra group by c.voce) v), '{}'))
          order by r.squadra) from righe r),
      'movimenti', (select coalesce(jsonb_object_agg(c.id, c.voce), '{}') from contati c)));
end $$;
grant execute on function public.fpf_leggi() to authenticated;

-- p_totali: [{"squadra", "totale"}], quelli visti nella pagina.
create function public.fpf_conferma(p_totali jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_stagione int := interno.fpf_stagione();
  v_manca text[];
begin
  perform accesso.richiedi_triumvirato();
  lock table public.fpf, public.nba, public.crediti_leghe, public.movimenti in share row exclusive mode;
  if exists (select from public.fpf where stagione = v_stagione + 1) then
    raise exception 'L''FPF è già confermato';
  end if;
  v_manca := interno.fpf_manca(v_stagione);
  if cardinality(v_manca) > 0 then
    raise exception '%', v_manca[1];
  end if;
  insert into public.fpf (stagione, squadra, residuo, movimenti, totale, prima, dopo, dal, al, autore)
    select v_stagione + 1, c.squadra, c.residuo, c.movimenti, c.totale, c.prima, c.dopo, p.dal, p.al, (select auth.uid())
    from interno.fpf_calcola(v_stagione) c, interno.fpf_periodo(v_stagione) p;
  if exists (select from public.fpf f left join jsonb_to_recordset(p_totali) as x (squadra int, totale int) on x.squadra = f.squadra
      where f.stagione = v_stagione + 1 and x.totale is distinct from f.totale) then
    raise exception 'I dati sono cambiati: ricarica la pagina e controlla di nuovo i totali';
  end if;
end $$;
grant execute on function public.fpf_conferma(jsonb) to authenticated;

create function public.fpf_annulla(p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform accesso.richiedi_triumvirato();
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'Scrivi il motivo';
  end if;
  perform set_config('interno.motivo', btrim(p_motivo), true);
  delete from public.fpf where stagione = interno.fpf_stagione() + 1;
  if not found then
    raise exception 'L''FPF non è confermato: ricarica la pagina';
  end if;
end $$;
grant execute on function public.fpf_annulla(text) to authenticated;

-- Dopo l'FPF non si toccano più l'NBA e i crediti di gennaio da cui nasce.
create function interno.fermi_dopo_fpf() returns trigger
language plpgsql set search_path = '' as $$
declare r record := case when tg_op = 'DELETE' then old else new end;
begin
  if (tg_table_name = 'nba' or to_jsonb(r)->>'momento' = 'gennaio') and exists (select from public.fpf where stagione = r.stagione + 1) then
    raise exception 'L''FPF è già confermato con questi numeri: per cambiarli va prima annullato';
  end if;
  return r;
end $$;
create trigger fermi_dopo_fpf before insert or update or delete on public.nba
  for each row execute function interno.fermi_dopo_fpf();
create trigger fermi_dopo_fpf before insert or update or delete on public.crediti_leghe
  for each row execute function interno.fermi_dopo_fpf();
