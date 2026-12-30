-- Dichiarazione estiva degli 8+3 (attività 6.2, regolamento 12 e 14.2). La stessa tabella servirà per svincoli,
-- contratti nuovi e clausole: sono tutte richieste di una squadra che decide il Triumvirato.
-- Una bozza la vede solo la squadra, una richiesta inviata anche il Triumvirato, una approvata tutti.

create table public.dichiarazioni (
  id int generated always as identity primary key,
  tipo text not null constraint dichiarazioni_tipo check (tipo in ('estiva', 'svincolo', 'contratto', 'clausole')),
  squadra int not null references public.squadre,
  stagione int not null references public.stagioni,
  stato text not null default 'bozza' check (stato in ('bozza', 'inviata', 'approvata', 'respinta', 'annullata')),
  obiettivo int check (obiettivo between 1 and 5 and tipo = 'estiva'),
  autore uuid not null references public.utenti,
  creata_il timestamptz not null default now(),
  inviata_il timestamptz,
  decisa_da uuid references public.utenti,
  decisa_il timestamptz,
  motivo text check (motivo = btrim(motivo) and motivo <> ''),
  check (stato = 'bozza' or inviata_il is not null),
  check ((stato in ('approvata', 'respinta')) <= (decisa_il is not null))
);
comment on column public.dichiarazioni.stagione is 'Per l''estiva, la stagione che comincia con l''asta';
comment on column public.dichiarazioni.obiettivo is 'Piazzamento promesso alla dirigenza; vuoto se non chiede il bonus';
comment on column public.dichiarazioni.motivo is 'Perché è stata respinta o riaperta';
create unique index dichiarazioni_una_estiva on public.dichiarazioni (squadra, stagione) where tipo = 'estiva' and stato <> 'annullata';
create index dichiarazioni_stagione on public.dichiarazioni (stagione);
create index dichiarazioni_autore on public.dichiarazioni (autore);
create index dichiarazioni_decisa_da on public.dichiarazioni (decisa_da);
alter table public.dichiarazioni enable row level security;

create table public.dichiarazioni_giocatori (
  dichiarazione int not null references public.dichiarazioni on delete cascade,
  giocatore int not null references public.giocatori,
  tesseramento int not null references public.tesseramenti,
  come text not null constraint dichiarazioni_come check (come in ('contratto', 'conferma', 'estivo', 'u21')),
  importo int check (importo >= 0),
  primary key (dichiarazione, giocatore)
);
comment on column public.dichiarazioni_giocatori.come is
  'Perché resta. I contratti in corso si aggiungono da soli quando la dichiarazione parte';
comment on column public.dichiarazioni_giocatori.importo is 'Quanto costa la conferma, fissato all''invio';
create index dichiarazioni_giocatori_giocatore on public.dichiarazioni_giocatori (giocatore);
create index dichiarazioni_giocatori_tesseramento on public.dichiarazioni_giocatori (tesseramento);
alter table public.dichiarazioni_giocatori enable row level security;

create trigger registra after insert or update or delete on public.dichiarazioni
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.dichiarazioni_giocatori
  for each row execute function interno.registra();

grant select on public.dichiarazioni, public.dichiarazioni_giocatori to authenticated;
create policy lettura on public.dichiarazioni for select to authenticated using (
  (select accesso.attivo()) and (
    stato = 'approvata' or squadra = (select accesso.squadra()) or (stato <> 'bozza' and (select accesso.triumvirato()))
  ));
-- Vale la regola della dichiarazione: chi non la vede non ne vede i giocatori.
create policy lettura on public.dichiarazioni_giocatori for select to authenticated
  using (exists (select from public.dichiarazioni d where d.id = dichiarazione));

-- Chi sarà di una squadra il giorno dell'asta e a che titolo può restare. Conta anche chi arriva quel giorno
-- con una trattativa estiva (Decreto Matte) e chi è in prestito.
create function interno.candidati(p_squadra int, p_stagione int) returns table (
  giocatore int, tesseramento int, prezzo int, contratto_anni int, estivo boolean, u21 boolean,
  conferma int, conferma_no text, fvm_giugno int, fvm_agosto int
)
language plpgsql stable set search_path = '' as $$
declare
  v_asta date := (select asta_il from public.stagioni where anno = p_stagione);
  v_eta int := interno.parametro(p_stagione, 'u21_eta');
  v_percento numeric := interno.parametro(p_stagione, 'conferma_percento');
begin
  if v_asta is null then
    raise exception 'Il Triumvirato non ha ancora fissato la data dell''asta';
  end if;
  return query
  select x.giocatore, x.id, x.prezzo, x.anni, x.estivo, x.u21,
    case when x.no is null then ceil(x.prezzo * v_percento / 100)::int end, x.no, x.giugno, x.agosto
  from (
    select t.giocatore, t.id, t.prezzo, c.anni, e.estivo, (g.nato_il + make_interval(years => v_eta))::date > v_asta as u21,
      case
        when c.anni is not null then 'È sotto contratto'
        when p.squadra = p_squadra then 'È in prestito'
        when e.estivo then 'È un acquisto estivo'
        when exists (select from public.contratti k where k.tesseramento = t.id) then 'Il suo contratto è scaduto'
        else (select 'Già confermato nel ' || min(d.stagione)
          from public.dichiarazioni d join public.dichiarazioni_giocatori y on y.dichiarazione = d.id
          where y.tesseramento = t.id and y.come = 'conferma' and d.stato = 'approvata' and d.stagione < p_stagione)
      end as no,
      (select f.valore from public.fvm f join public.fotografie h on h.data = f.fotografia
        where f.giocatore = t.giocatore and h.momento = 'giugno' and extract(year from h.data) = p_stagione) as giugno,
      (select f.valore from public.fvm f join public.fotografie h on h.data = f.fotografia
        where f.giocatore = t.giocatore and h.momento = 'agosto' and extract(year from h.data) = p_stagione) as agosto
    from public.tesseramenti t
    join public.giocatori g on g.id = t.giocatore
    left join public.prestiti p on p.tesseramento = t.id and v_asta between coalesce(p.dal, '-infinity') and p.al
    left join lateral (
      select extract(year from k.al)::int - p_stagione + 1 as anni from public.contratti k
      where k.tesseramento = t.id and t.squadra = p_squadra and v_asta between coalesce(k.dal, '-infinity') and k.al
    ) c on true
    cross join lateral (
      select c.anni is null and (coalesce(p.squadra = p_squadra, false) or coalesce(t.dal >= make_date(p_stagione, 7, 1), false)) as estivo
    ) e
    where v_asta >= coalesce(t.dal, '-infinity') and v_asta < coalesce(t.al, 'infinity')
      -- Chi è prestato ad altri sta nella loro rosa: qui conta solo se ha un contratto.
      and (coalesce(p.squadra, t.squadra) = p_squadra or t.squadra = p_squadra and c.anni is not null)
  ) x;
end $$;

create function public.dichiarazione_candidati(p_squadra int, p_stagione int) returns table (
  giocatore int, nome text, ruoli text[], serie_a text, prezzo int, contratto_anni int, estivo boolean, u21 boolean,
  conferma int, conferma_no text, fvm_giugno int, fvm_agosto int
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not accesso.attivo() then
    raise exception 'Serve un accesso attivo' using errcode = '42501';
  end if;
  return query select c.giocatore, g.nome, g.ruoli, g.serie_a, c.prezzo, c.contratto_anni, c.estivo, c.u21, c.conferma,
      c.conferma_no, c.fvm_giugno, c.fvm_agosto
    from interno.candidati(p_squadra, p_stagione) c join public.giocatori g on g.id = c.giocatore
    order by c.prezzo desc, g.nome;
end $$;
grant execute on function public.dichiarazione_candidati(int, int) to authenticated;

create function interno.dichiarazioni_aperte() returns int
language sql stable set search_path = '' as $$
  select min(anno) from public.stagioni where stato <> 'chiusa' and dichiarazioni_al > now()
$$;
comment on function interno.dichiarazioni_aperte is 'La stagione per cui si può inviare la dichiarazione estiva; vuoto se è chiusa';

-- La bozza estiva della squadra di chi sta chiedendo, bloccata fino a fine operazione.
create function interno.mia_dichiarazione(p_dichiarazione int) returns public.dichiarazioni
language plpgsql set search_path = '' as $$
declare d public.dichiarazioni;
begin
  select * into d from public.dichiarazioni where id = p_dichiarazione for update;
  if not found then
    raise exception 'Questa dichiarazione non esiste più';
  end if;
  perform accesso.richiedi_squadra(d.squadra);
  return d;
end $$;

create function interno.richiedi_dichiarazioni_aperte(d public.dichiarazioni) returns void
language plpgsql stable set search_path = '' as $$
begin
  if interno.dichiarazioni_aperte() is distinct from d.stagione then
    raise exception 'Il termine per le dichiarazioni è passato: chiedi al Triumvirato di riaprirlo';
  end if;
end $$;

create function public.dichiarazione_crea() returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_mia int := accesso.squadra();
  v_stagione int := interno.dichiarazioni_aperte();
  v_id int;
begin
  perform accesso.richiedi_squadra(v_mia);
  if v_stagione is null then
    raise exception 'Le dichiarazioni non sono ancora aperte';
  end if;
  insert into public.dichiarazioni (tipo, squadra, stagione, autore) values ('estiva', v_mia, v_stagione, (select auth.uid()))
    on conflict (squadra, stagione) where tipo = 'estiva' and stato <> 'annullata' do nothing returning id into v_id;
  if v_id is null then
    raise exception 'La dichiarazione di questa stagione c''è già: ricarica la pagina';
  end if;
  return v_id;
end $$;
grant execute on function public.dichiarazione_crea() to authenticated;

-- Una bozza si salva anche fuori limite. p_giocatori: [{"giocatore", "come"}], senza i contratti in corso.
create function public.dichiarazione_salva(p_dichiarazione int, p_obiettivo int, p_giocatori jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.dichiarazioni := interno.mia_dichiarazione(p_dichiarazione);
  r record;
begin
  if d.stato <> 'bozza' then
    raise exception 'Questa dichiarazione è già stata inviata: ritirala per modificarla';
  end if;
  update public.dichiarazioni set obiettivo = p_obiettivo where id = d.id;
  delete from public.dichiarazioni_giocatori g where g.dichiarazione = d.id
    and not exists (select from jsonb_to_recordset(p_giocatori) as x (giocatore int, come text)
      where x.giocatore = g.giocatore and x.come = g.come);
  for r in
    select x.giocatore, x.come, c.tesseramento
    from jsonb_to_recordset(p_giocatori) as x (giocatore int, come text)
    left join interno.candidati(d.squadra, d.stagione) c on c.giocatore = x.giocatore
  loop
    if r.come is null or r.come not in ('conferma', 'estivo', 'u21') then
      raise exception 'I contratti in corso non si scelgono: contano da soli';
    end if;
    if r.tesseramento is null then
      raise exception '% non sarà nella tua rosa il giorno dell''asta: toglilo',
        coalesce((select nome from public.giocatori where id = r.giocatore), 'Un giocatore');
    end if;
    insert into public.dichiarazioni_giocatori (dichiarazione, giocatore, tesseramento, come)
      values (d.id, r.giocatore, r.tesseramento, r.come) on conflict do nothing;
  end loop;
end $$;
grant execute on function public.dichiarazione_salva(int, int, jsonb) to authenticated;

-- Si ferma al primo problema. Vale all'invio e, di nuovo, quando il Triumvirato approva.
create function interno.controlla_dichiarazione(d public.dichiarazioni) returns void
language plpgsql stable set search_path = '' as $$
declare
  r record;
  v_problema text;
begin
  for r in
    select y.come, g.nome, y.tesseramento, c.tesseramento as oggi, c.contratto_anni, c.estivo, c.u21, c.conferma_no
    from public.dichiarazioni_giocatori y
    join public.giocatori g on g.id = y.giocatore
    left join interno.candidati(d.squadra, d.stagione) c on c.giocatore = y.giocatore
    where y.dichiarazione = d.id and y.come <> 'contratto'
    order by g.nome
  loop
    if r.oggi is distinct from r.tesseramento then
      raise exception '% non sarà nella rosa il giorno dell''asta: toglilo', r.nome;
    elsif r.come = 'conferma' and r.conferma_no is not null then
      raise exception '% non si può confermare. %', r.nome, r.conferma_no;
    elsif r.come = 'estivo' and not r.estivo then
      raise exception '% non è un acquisto estivo', r.nome;
    -- Senza data di nascita passa: lo verifica il Triumvirato.
    elsif r.come = 'u21' and (not r.u21 or r.contratto_anni is not null) then
      raise exception '% non può stare tra gli U21', r.nome;
    end if;
  end loop;
  select interno.problema_slot(d.stagione, d.squadra, c.triennali, c.biennali, y.conferme, y.estivi, y.u21) into v_problema
  from (select count(*) filter (where contratto_anni >= 3)::int as triennali, count(*) filter (where contratto_anni < 3)::int as biennali
      from interno.candidati(d.squadra, d.stagione)) c,
    (select count(*) filter (where come = 'conferma')::int as conferme, count(*) filter (where come = 'estivo')::int as estivi,
        count(*) filter (where come = 'u21')::int as u21
      from public.dichiarazioni_giocatori where dichiarazione = d.id) y;
  if v_problema is not null then
    raise exception 'Fuori limite: %', v_problema;
  end if;
end $$;

create function public.dichiarazione_invia(p_dichiarazione int) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.dichiarazioni := interno.mia_dichiarazione(p_dichiarazione);
begin
  if d.stato <> 'bozza' then
    raise exception 'Questa dichiarazione è già stata inviata: ricarica la pagina';
  end if;
  perform interno.richiedi_dichiarazioni_aperte(d);
  perform interno.controlla_dichiarazione(d);
  update public.dichiarazioni_giocatori y set importo = c.conferma
    from interno.candidati(d.squadra, d.stagione) c
    where y.dichiarazione = d.id and y.come = 'conferma' and c.giocatore = y.giocatore;
  insert into public.dichiarazioni_giocatori (dichiarazione, giocatore, tesseramento, come)
    select d.id, giocatore, tesseramento, 'contratto' from interno.candidati(d.squadra, d.stagione) where contratto_anni is not null;
  update public.dichiarazioni set stato = 'inviata', inviata_il = now(), motivo = null, decisa_da = null, decisa_il = null
    where id = d.id;
end $$;
grant execute on function public.dichiarazione_invia(int) to authenticated;

-- Torna una bozza: chi l'aveva scritta la corregge e la invia di nuovo, finché il termine non è passato.
create function interno.torna_bozza(p_dichiarazione int) returns void
language sql set search_path = '' as $$
  delete from public.dichiarazioni_giocatori where dichiarazione = p_dichiarazione and come = 'contratto';
  update public.dichiarazioni_giocatori set importo = null where dichiarazione = p_dichiarazione;
  update public.dichiarazioni set stato = 'bozza' where id = p_dichiarazione;
$$;

create function public.dichiarazione_ritira(p_dichiarazione int) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.dichiarazioni := interno.mia_dichiarazione(p_dichiarazione);
begin
  if d.stato = 'approvata' then
    raise exception 'È già stata approvata: per cambiarla deve riaprirla il Triumvirato';
  elsif d.stato not in ('inviata', 'respinta') then
    raise exception 'Questa dichiarazione non è stata inviata: ricarica la pagina';
  end if;
  perform interno.richiedi_dichiarazioni_aperte(d);
  perform interno.torna_bozza(d.id);
end $$;
grant execute on function public.dichiarazione_ritira(int) to authenticated;
