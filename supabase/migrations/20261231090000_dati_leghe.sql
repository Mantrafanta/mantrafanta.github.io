-- Dati da Leghe (attività 7.2, regolamento 8.1, 14.1 e 14.2). L'admin conferma i numeri della classifica, aggiunge a mano
-- i gettoni e, due volte l'anno, scrive i crediti residui letti su Leghe: l'app non li può ricavare da nessun file.

create function interno.oggi() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Europe/Rome')::date $$;
comment on function interno.oggi is 'Il giorno di oggi in Italia; le prove la sostituiscono per spostarsi nel tempo';

insert into public.parametri_definizioni (ordine, argomento, chiave, nome, unita, passo, minimo, massimo, regola)
  values (716, 'bonus', 'gettoni_max', 'Gettoni massimi in una stagione', 'volte', 1, 0, 50, '8.1');
insert into public.parametri (stagione, chiave, valore) select anno, 'gettoni_max', 2 from public.stagioni where stato <> 'chiusa';

create table public.dati_leghe (
  stagione int not null references public.stagioni,
  momento text not null check (momento in ('gennaio', 'giugno')),
  squadra int not null references public.squadre,
  gol int not null check (gol >= 0),
  posizione int check (posizione > 0),
  pareggiate int check (pareggiate >= 0),
  perse int check (perse >= 0),
  gettoni int check (gettoni >= 0),
  obiettivo int check (obiettivo between 1 and 5),
  a_mano boolean not null,
  data date not null,
  autore uuid not null references public.utenti,
  confermati_il timestamptz not null default now(),
  primary key (stagione, momento, squadra),
  constraint dati_leghe_posizione unique (stagione, momento, posizione),
  check (num_nonnulls(posizione, pareggiate, perse, gettoni) = case momento when 'giugno' then 4 else 0 end),
  check (momento = 'giugno' or obiettivo is null)
);
comment on table public.dati_leghe is 'I numeri confermati, da cui nascono crediti ed euro. A gennaio servono solo i gol';
comment on column public.dati_leghe.gol is 'Totale dall''inizio della stagione';
comment on column public.dati_leghe.obiettivo is 'Piazzamento promesso alla dirigenza prima della stagione; vuoto se non ha chiesto il bonus';
comment on column public.dati_leghe.a_mano is 'Vero se i numeri della classifica non sono quelli del file';
comment on column public.dati_leghe.data is 'Il giorno in cui contano i crediti';
create index dati_leghe_squadra on public.dati_leghe (squadra);
create index dati_leghe_autore on public.dati_leghe (autore);
alter table public.dati_leghe enable row level security;

create table public.crediti_leghe (
  stagione int not null references public.stagioni,
  momento text not null check (momento in ('gennaio', 'giugno')),
  squadra int not null references public.squadre,
  crediti int not null,
  letti_il date not null,
  autore uuid not null references public.utenti,
  salvati_il timestamptz not null default now(),
  primary key (stagione, momento, squadra)
);
comment on table public.crediti_leghe is
  'Crediti residui letti su Leghe: dopo il mercato di gennaio per l''FPF, a giugno prima dell''NBA';
create index crediti_leghe_squadra on public.crediti_leghe (squadra);
create index crediti_leghe_autore on public.crediti_leghe (autore);
alter table public.crediti_leghe enable row level security;

create trigger registra after insert or update or delete on public.dati_leghe
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.crediti_leghe
  for each row execute function interno.registra();
grant select on public.dati_leghe, public.crediti_leghe to authenticated;
create policy lettura on public.dati_leghe for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.crediti_leghe for select to authenticated using ((select accesso.attivo()));

-- Annulla con movimenti contrari tutto ciò che un'operazione ha scritto e che non è già stato corretto.
create function interno.annulla_operazione(p_operazione text, p_motivo text) returns void
language sql set search_path = '' as $$
  select interno.annulla_movimento(m.id, p_motivo) from public.movimenti m
  where m.operazione = p_operazione and m.corregge is null
    and not exists (select from public.movimenti c where c.corregge = m.id)
$$;

-- p_squadre: [{"squadra", "gol", "posizione", "pareggiate", "perse", "gettoni", "obiettivo"}]; a gennaio solo squadra e gol.
create function public.dati_leghe_conferma(p_momento text, p_data date, p_squadre jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := interno.oggi();
  v_squadre int := (select count(*) from public.squadre);
  v_operazione text;
  v_giornate int;
  v_gettoni int;
  s public.stagioni;
  r record;
begin
  perform accesso.richiedi_admin();
  if p_momento is null or p_momento not in ('gennaio', 'giugno') then
    raise exception 'Scegli se sono i dati di gennaio o di giugno';
  end if;
  select * into s from public.stagioni where stato = 'in_corso';
  if p_data is null or p_data > v_oggi or p_data < make_date(s.anno, 7, 1) then
    raise exception 'La data deve essere nella stagione % e non nel futuro', s.nome;
  end if;
  v_operazione := format('Dati %s %s', p_momento, s.anno);
  v_giornate := interno.parametro(s.anno, 'giornate');
  v_gettoni := interno.parametro(s.anno, 'gettoni_max');
  lock table public.dati_leghe, public.movimenti in share row exclusive mode;
  if exists (select from public.dati_leghe where stagione = s.anno and (momento = p_momento or momento = 'giugno')) then
    raise exception 'Questi dati sono già stati confermati: per cambiarli annulla prima la conferma';
  end if;

  for r in
    select q.id, q.nome, x.* from public.squadre q
    left join jsonb_to_recordset(p_squadre) as x
      (squadra int, gol int, posizione int, pareggiate int, perse int, gettoni int, obiettivo int) on x.squadra = q.id
    order by q.nome
  loop
    if r.gol is null or p_momento = 'giugno' and num_nonnulls(r.posizione, r.pareggiate, r.perse, r.gettoni) < 4 then
      raise exception 'Mancano dei dati di %', r.nome;
    end if;
    if p_momento = 'giugno' and r.posizione not between 1 and v_squadre then
      raise exception 'La posizione di % deve essere tra 1 e %', r.nome, v_squadre;
    end if;
    if r.pareggiate + r.perse > v_giornate then
      raise exception 'Pareggi e sconfitte di % sono più delle % giornate', r.nome, v_giornate;
    end if;
    if r.gettoni > v_gettoni then
      raise exception '% ha % gettoni, il massimo è %', r.nome, r.gettoni, v_gettoni;
    end if;
  end loop;
  if p_momento = 'giugno' and (select count(distinct posizione) <> v_squadre
      from jsonb_to_recordset(p_squadre) as x (squadra int, posizione int)) then
    raise exception 'Le posizioni finali devono essere tutte diverse';
  end if;

  -- L'obiettivo dichiarato nell'app vale più di quello scritto a mano.
  insert into public.dati_leghe (stagione, momento, squadra, gol, posizione, pareggiate, perse, gettoni, obiettivo, a_mano, data, autore)
  select s.anno, p_momento, x.squadra, x.gol, x.posizione, x.pareggiate, x.perse, x.gettoni,
    case when p_momento = 'gennaio' then null when d.id is null then x.obiettivo else d.obiettivo end,
    case p_momento when 'gennaio' then x.gol is distinct from c.gol
      else (x.gol, x.posizione, x.pareggiate, x.perse) is distinct from (c.gol, c.posizione, c.pareggiate, c.perse) end,
    p_data, (select auth.uid())
  from jsonb_to_recordset(p_squadre) as x
    (squadra int, gol int, posizione int, pareggiate int, perse int, gettoni int, obiettivo int)
  left join public.dichiarazioni d on d.squadra = x.squadra and d.stagione = s.anno and d.tipo = 'estiva' and d.stato = 'approvata'
  left join public.classifiche c on c.squadra = x.squadra
    and c.caricamento = (select max(caricamento) from public.classifiche where stagione = s.anno and momento = p_momento);

  -- Gol: il totale meno ciò che è già stato accreditato, comunque sia stato accreditato.
  for r in
    select q.nome, d.squadra, d.gol * interno.parametro(s.anno, 'bonus_gol')::int
        - coalesce((select sum(m.importo) from public.movimenti m
          where m.squadra = d.squadra and m.stagione = s.anno and m.causale = 'gol'), 0)::int as crediti
    from public.dati_leghe d join public.squadre q on q.id = d.squadra
    where d.stagione = s.anno and d.momento = p_momento order by q.nome
  loop
    if r.crediti < 0 then
      raise exception '% ha meno gol di quelli già accreditati: controlla il numero', r.nome;
    end if;
    insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, autore)
    select s.anno, r.squadra, p_data, 'gol', case p_momento when 'gennaio' then 'Gol della prima parte' else 'Gol della seconda parte' end,
      r.crediti, v_operazione, (select auth.uid()) where r.crediti > 0;
  end loop;

  insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, autore)
  select s.anno, x.squadra, p_data, x.causale, x.descrizione, x.importo, v_operazione, (select auth.uid())
  from (
    select squadra, 'dirigenza' as causale, format('Obiettivo mancato: promesso il %s° posto, arrivata %sª', obiettivo, posizione) as descrizione,
      -ceil(interno.parametro(s.anno, 'dirigenza_' || obiettivo) * interno.parametro(s.anno, 'dirigenza_malus_percento') / 100)::int as importo
    from public.dati_leghe where stagione = s.anno and momento = p_momento and posizione > obiettivo
    union all
    select squadra, 'gettoni', case gettoni when 1 then '1 gettone usato' else gettoni || ' gettoni usati' end,
      -gettoni * interno.parametro(s.anno, 'gettone_costo')::int
    from public.dati_leghe where stagione = s.anno and momento = p_momento and gettoni > 0
  ) x where x.importo <> 0;
end $$;
grant execute on function public.dati_leghe_conferma(text, date, jsonb) to authenticated;

create function public.dati_leghe_annulla(p_momento text, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
begin
  perform accesso.richiedi_admin();
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'Scrivi il motivo';
  end if;
  lock table public.dati_leghe, public.movimenti in share row exclusive mode;
  if p_momento = 'gennaio' and exists (select from public.dati_leghe where stagione = v_stagione and momento = 'giugno') then
    raise exception 'I dati di giugno partono da questi: annulla prima quelli';
  end if;
  perform set_config('interno.motivo', btrim(p_motivo), true);
  delete from public.dati_leghe where stagione = v_stagione and momento = p_momento;
  if not found then
    raise exception 'Questi dati non sono confermati: ricarica la pagina';
  end if;
  perform interno.annulla_operazione(format('Dati %s %s', p_momento, v_stagione), p_motivo);
end $$;
grant execute on function public.dati_leghe_annulla(text, text) to authenticated;

-- p_crediti: [{"squadra", "crediti"}], una riga per squadra. Salvando di nuovo si sostituiscono tutti.
create function public.crediti_leghe_salva(p_momento text, p_letti_il date, p_crediti jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := interno.oggi();
  v_dal date;
  v_al date;
  s public.stagioni;
  v_manca text;
begin
  perform accesso.richiedi_admin();
  if p_momento is null or p_momento not in ('gennaio', 'giugno') then
    raise exception 'Scegli se sono i crediti di gennaio o di giugno';
  end if;
  select * into s from public.stagioni where stato = 'in_corso';
  v_dal := make_date(s.anno + 1, case p_momento when 'gennaio' then 1 else 5 end, 1);
  v_al := case p_momento when 'gennaio' then make_date(s.anno + 1, 4, 30) else make_date(s.anno + 1, 7, 31) end;
  if p_letti_il is null or p_letti_il not between v_dal and v_al or p_letti_il > v_oggi then
    raise exception 'Il giorno in cui li hai letti deve essere tra % e %, e non nel futuro',
      to_char(v_dal, 'DD/MM/YYYY'), to_char(v_al, 'DD/MM/YYYY');
  end if;
  -- A giugno i crediti di fine stagione devono essere già su Leghe, altrimenti l'NBA li conterebbe due volte o mai.
  if p_momento = 'giugno' and p_letti_il < (select max(data) from public.dati_leghe where stagione = s.anno and momento = 'giugno') then
    raise exception 'Leggi i crediti dopo aver riportato su Leghe quelli di fine stagione';
  end if;
  if p_momento = 'giugno' and not exists (select from public.dati_leghe where stagione = s.anno and momento = 'giugno') then
    raise exception 'Prima conferma i dati di fine stagione e riporta i crediti su Leghe';
  end if;
  select q.nome into v_manca from public.squadre q
    left join jsonb_to_recordset(p_crediti) as x (squadra int, crediti int) on x.squadra = q.id
    where x.crediti is null order by q.nome limit 1;
  if v_manca is not null then
    raise exception 'Mancano i crediti di %', v_manca;
  end if;
  insert into public.crediti_leghe (stagione, momento, squadra, crediti, letti_il, autore)
    select s.anno, p_momento, x.squadra, x.crediti, p_letti_il, (select auth.uid())
    from jsonb_to_recordset(p_crediti) as x (squadra int, crediti int)
  on conflict (stagione, momento, squadra) do update
    set crediti = excluded.crediti, letti_il = excluded.letti_il, autore = excluded.autore, salvati_il = now();
end $$;
grant execute on function public.crediti_leghe_salva(text, date, jsonb) to authenticated;
