-- Svincoli con il recupero calcolato e, per chi lascia la Serie A a mercato chiuso, il sostituto (attività 6.4,
-- regolamento 12.4, 13.2, 13.3 e 17). Uno svincolo è una richiesta come le altre: la decide il Triumvirato.

alter table public.dichiarazioni
  -- Prima rifiutava ogni richiesta diversa dall'estiva, anche senza obiettivo.
  drop constraint dichiarazioni_check,
  add constraint dichiarazioni_obiettivo check (obiettivo is null or obiettivo between 1 and 5 and tipo = 'estiva'),
  add column caso text,
  add constraint dichiarazioni_caso check (
    (tipo = 'svincolo') = (caso is not null) and caso in ('volontario', 'lascia', 'estero', 'u21', 'esubero'));
comment on column public.dichiarazioni.caso is
  'Perché si svincola: lascia = va via dalla Serie A ma resta in Italia, u21 = U21 non portato negli 8+3';
alter table public.dichiarazioni_giocatori
  drop constraint dichiarazioni_come,
  add constraint dichiarazioni_come check (come in ('contratto', 'conferma', 'estivo', 'u21', 'svincolo', 'sostituto')),
  alter column tesseramento drop not null,
  add constraint dichiarazioni_tesseramento check (tesseramento is not null or come = 'sostituto');
comment on column public.dichiarazioni_giocatori.importo is
  'Il costo della conferma, il recupero dello svincolo o il prezzo del sostituto, fissati all''invio';
comment on column public.dichiarazioni_giocatori.tesseramento is 'Vuoto per un sostituto non ancora approvato';

-- Quanto si recupera in ogni caso, e perché un caso non vale. p_giorno è quello della richiesta: se il mercato chiude o
-- arriva un FVM nuovo prima dell'approvazione, conta ancora la situazione di quel giorno. Senza proprietaria nessuna riga.
create function interno.casi_svincolo(p_giocatore int, p_giorno date) returns table (
  caso text, tesseramento int, squadra int, base text, valore int, percento int, recupero int, vietato text
)
language plpgsql stable set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
  v_aperto boolean := exists (select from public.sessioni where p_giorno between dal and coalesce(al, 'infinity'));
  v_u21 date;
  v_giovane boolean;
  v_contratto boolean;
  v_bloccato text;
  v_prestito date;
  v_fvm int;
  t public.tesseramenti;
begin
  select * into t from public.tesseramenti x
    where x.giocatore = p_giocatore and v_oggi >= coalesce(x.dal, '-infinity') and v_oggi < coalesce(x.al, 'infinity');
  if not found then
    return;
  end if;
  v_contratto := exists (select from public.contratti c where c.tesseramento = t.id and p_giorno between coalesce(c.dal, '-infinity') and c.al);
  v_fvm := (select f.valore from public.fvm f where f.giocatore = p_giocatore and f.fotografia <= p_giorno order by f.fotografia desc limit 1);
  -- Prima dell'asta un U21 ha già il FVM di giugno: la finestra è quella della stagione che comincia.
  select s.asta_il into v_u21 from public.stagioni s
    where s.anno = extract(year from p_giorno) and extract(month from p_giorno) >= 6 and p_giorno <= s.asta_il;
  v_giovane := (select (g.nato_il + make_interval(years => interno.parametro(v_stagione, 'u21_eta')::int))::date > v_u21
    from public.giocatori g where g.id = p_giocatore);

  select max(p.al) into v_prestito from public.prestiti p where p.tesseramento = t.id and p.al >= v_oggi;
  if t.al is not null then
    v_bloccato := format('È già ceduto dal %s', to_char(t.al, 'DD/MM/YYYY'));
  elsif v_prestito is not null then
    v_bloccato := format('È in prestito fino al %s: prima va interrotto', to_char(v_prestito, 'DD/MM/YYYY'));
  end if;

  return query
  select y.caso, t.id, t.squadra, y.base, y.valore, y.percento, ceil(y.valore * y.percento / 100.0)::int,
    coalesce(v_bloccato, y.no, case when y.valore is null then 'Manca il FVM di Lega' end)
  from (
    select x.caso, x.percento, x.no,
      case when v_contratto or x.caso = 'u21' and v_fvm is not null then 'fvm' else 'prezzo' end as base,
      case when v_contratto then v_fvm when x.caso = 'u21' then coalesce(v_fvm, t.prezzo) else t.prezzo end as valore, x.n
    from (values
      (1, 'volontario', interno.parametro(v_stagione, 'svincolo_percento')::int,
        case when not v_aperto then 'Il mercato è chiuso' end),
      (2, 'estero', interno.parametro(v_stagione, 'svincolo_estero_percento')::int, null),
      (3, 'lascia', interno.parametro(v_stagione, 'svincolo_percento')::int, null),
      (4, 'u21', 100, case
        when v_u21 is null then 'Vale da giugno fino all''asta'
        when v_contratto then 'È sotto contratto'
        when not v_giovane then 'Non è un U21' end),
      (5, 'esubero', interno.parametro(v_stagione, 'svincolo_percento')::int, null)
    ) x (n, caso, percento, no)
  ) y order by y.n;
end $$;

create function public.svincolo_casi(p_giocatore int) returns table (
  caso text, squadra int, base text, valore int, percento int, recupero int, vietato text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not accesso.attivo() then
    raise exception 'Serve un accesso attivo' using errcode = '42501';
  end if;
  return query select c.caso, c.squadra, c.base, c.valore, c.percento, c.recupero, c.vietato
    from interno.casi_svincolo(p_giocatore, (now() at time zone 'Europe/Rome')::date) c
    where c.caso <> 'esubero' or accesso.triumvirato();
end $$;
grant execute on function public.svincolo_casi(int) to authenticated;

-- Il sostituto è un giocatore libero con almeno un ruolo Mantra in comune con chi è partito.
create function interno.controlla_sostituto(p_giocatore int, p_sostituto int) returns void
language plpgsql stable set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  g public.giocatori;
  s public.giocatori;
begin
  select * into g from public.giocatori where id = p_giocatore;
  select * into s from public.giocatori where id = p_sostituto;
  if s.id is null then
    raise exception 'Il sostituto non è nell''app: l''admin deve caricare la lista calciatori';
  elsif exists (select from public.tesseramenti where giocatore = s.id and coalesce(al, 'infinity') > v_oggi) then
    raise exception '% non è libero: è già di una squadra', s.nome;
  elsif s.serie_a is null then
    raise exception '% non è nell''ultimo listone', s.nome;
  elsif not s.ruoli && g.ruoli then
    raise exception '% non ha un ruolo in comune con %', s.nome, g.nome;
  end if;
end $$;

-- Per la propria squadra; un membro del Triumvirato può registrarlo anche per un'altra.
create function public.svincolo_richiedi(p_giocatore int, p_caso text, p_sostituto int default null, p_prezzo int default null)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  c record;
  v_id int;
begin
  select * into c from interno.casi_svincolo(p_giocatore, v_oggi) x where x.caso = p_caso;
  if not found then
    raise exception 'Questo giocatore non si può svincolare: ricarica la pagina';
  end if;
  if not accesso.triumvirato() then
    perform accesso.richiedi_squadra(c.squadra);
    if p_caso = 'esubero' then
      raise exception 'Un esubero lo registra il Triumvirato';
    end if;
  end if;
  if c.vietato is not null then
    raise exception 'Non si può svincolare così. %', c.vietato;
  end if;
  perform 1 from public.giocatori where id = p_giocatore for update;
  if exists (select from public.dichiarazioni d join public.dichiarazioni_giocatori y on y.dichiarazione = d.id
      where d.tipo = 'svincolo' and d.stato = 'inviata' and y.come = 'svincolo' and y.giocatore = p_giocatore) then
    raise exception 'C''è già una richiesta di svincolo per questo giocatore';
  end if;
  if p_sostituto is not null then
    if p_caso not in ('estero', 'lascia') then
      raise exception 'Il sostituto vale solo per chi lascia la Serie A';
    elsif interno.sessione_aperta() is not null then
      raise exception 'A mercato aperto il sostituto si prende come ogni altro acquisto';
    elsif p_prezzo is null or p_prezzo < 1 then
      raise exception 'Scrivi quanto è costato il sostituto';
    end if;
    perform interno.controlla_sostituto(p_giocatore, p_sostituto);
  end if;
  insert into public.dichiarazioni (tipo, caso, squadra, stagione, autore, stato, inviata_il)
    values ('svincolo', p_caso, c.squadra, (select anno from public.stagioni where stato = 'in_corso'), (select auth.uid()), 'inviata', now())
    returning id into v_id;
  insert into public.dichiarazioni_giocatori (dichiarazione, giocatore, tesseramento, come, importo)
    values (v_id, p_giocatore, c.tesseramento, 'svincolo', c.recupero);
  if p_sostituto is not null then
    insert into public.dichiarazioni_giocatori (dichiarazione, giocatore, come, importo) values (v_id, p_sostituto, 'sostituto', p_prezzo);
  end if;
  return v_id;
end $$;
grant execute on function public.svincolo_richiedi(int, text, int, int) to authenticated;

-- Il giocatore esce oggi e il recupero entra oggi. Il contratto resta sul tesseramento chiuso, quindi decade.
create function interno.approva_svincolo(d public.dichiarazioni) returns void
language plpgsql set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  x record;
  s record;
  c record;
  v_tesseramento int;
begin
  select y.*, g.nome into x from public.dichiarazioni_giocatori y join public.giocatori g on g.id = y.giocatore
    where y.dichiarazione = d.id and y.come = 'svincolo';
  select y.*, g.nome into s from public.dichiarazioni_giocatori y join public.giocatori g on g.id = y.giocatore
    where y.dichiarazione = d.id and y.come = 'sostituto';
  select * into c from interno.casi_svincolo(x.giocatore, (d.inviata_il at time zone 'Europe/Rome')::date) z where z.caso = d.caso;
  if c.tesseramento is distinct from x.tesseramento then
    raise exception '% non è più di questa squadra: respingi la richiesta', x.nome;
  elsif c.vietato is not null then
    raise exception '% non si può svincolare. %', x.nome, c.vietato;
  elsif c.recupero <> x.importo then
    raise exception 'Prezzo o FVM di % sono cambiati: respingi la richiesta, così la squadra la rimanda aggiornata', x.nome;
  end if;

  update public.tesseramenti set al = v_oggi where id = x.tesseramento;
  if x.importo > 0 then
    insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, autore)
      values (d.stagione, d.squadra, v_oggi, 'svincolo', 'Svincolo di ' || x.nome, x.importo, 'Svincolo ' || d.id, (select auth.uid()));
  end if;
  if s.giocatore is null then
    return;
  end if;
  perform interno.controlla_sostituto(x.giocatore, s.giocatore);
  insert into public.tesseramenti (giocatore, squadra, prezzo, dal) values (s.giocatore, d.squadra, s.importo, v_oggi)
    returning id into v_tesseramento;
  update public.dichiarazioni_giocatori set tesseramento = v_tesseramento where dichiarazione = d.id and giocatore = s.giocatore;
  -- Come un acquisto dal file delle rose: se lì il prezzo è diverso, si corregge da lì.
  insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, autore)
    values (d.stagione, d.squadra, v_oggi, 'asta', format('%s, sostituto di %s', s.nome, x.nome), -s.importo,
      'Acquisto ' || v_tesseramento, (select auth.uid()));
end $$;

create or replace function public.dichiarazione_approva(p_dichiarazione int) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.dichiarazioni := interno.dichiarazione_da_decidere(p_dichiarazione, 'inviata');
begin
  lock table public.tesseramenti, public.prestiti, public.contratti in share row exclusive mode;
  perform set_config('interno.motivo', 'Dichiarazione ' || d.id, true);
  case d.tipo
    when 'estiva' then perform interno.approva_estiva(d);
    when 'svincolo' then perform interno.approva_svincolo(d);
  end case;
  update public.dichiarazioni set stato = 'approvata', decisa_da = (select auth.uid()), decisa_il = now() where id = d.id;
end $$;

-- L'estiva torna una bozza; le altre richieste non ne hanno una e si annullano.
create or replace function public.dichiarazione_ritira(p_dichiarazione int) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.dichiarazioni := interno.mia_dichiarazione(p_dichiarazione);
begin
  if d.stato = 'approvata' then
    raise exception 'È già stata approvata: %', case d.tipo when 'estiva' then 'per cambiarla deve riaprirla il Triumvirato' else 'non si ritira più' end;
  elsif d.stato <> 'inviata' and (d.tipo <> 'estiva' or d.stato <> 'respinta') then
    raise exception 'Questa richiesta non aspetta più: ricarica la pagina';
  end if;
  if d.tipo = 'estiva' then
    perform interno.richiedi_dichiarazioni_aperte(d);
    perform interno.torna_bozza(d.id);
  else
    update public.dichiarazioni set stato = 'annullata' where id = d.id;
  end if;
end $$;
