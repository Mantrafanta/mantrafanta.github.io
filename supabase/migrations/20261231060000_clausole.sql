-- Clausole rescissorie (attività 6.6, regolamento 13.6): dopo il mercato di gennaio ogni squadra sceglie 3 giocatori.
-- L'importo è il doppio del FVM di Lega di agosto. Decadono il 1° luglio.

alter table public.stagioni
  add column clausole_dal date,
  add constraint stagioni_clausole check (clausole_dal is null or
    asta_il is not null and clausole_dal >= asta_il and clausole_dal <= make_date(anno + 1, 6, 30));
comment on column public.stagioni.clausole_dal is 'Da quando si scelgono le clausole, dopo il mercato di gennaio; vuoto se non si può';

-- Stessa funzione con una data in più: chi ha ancora aperta la pagina di prima può salvare lo stesso.
drop function public.stagione_calendario(int, date, timestamp, date, int);
create function public.stagione_calendario(
  p_stagione int, p_asta_il date, p_dichiarazioni_al timestamp, p_contratti_al date, p_coppa int, p_clausole_dal date default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  s public.stagioni;
begin
  perform accesso.richiedi_triumvirato();
  select * into s from public.stagioni where anno = p_stagione for update;
  if not found or s.stato = 'chiusa' then
    raise exception 'Questa stagione è chiusa';
  end if;
  if s.asta_il < v_oggi and (p_asta_il, p_dichiarazioni_al at time zone 'Europe/Rome', p_coppa)
      is distinct from (s.asta_il, s.dichiarazioni_al, s.coppa) then
    raise exception 'L''asta è già passata: si cambiano solo le date di contratti e clausole';
  end if;
  if extract(year from p_asta_il) <> p_stagione then
    raise exception 'L''asta della stagione % è nel %', s.nome, p_stagione;
  end if;
  if p_asta_il is null and num_nonnulls(p_dichiarazioni_al, p_contratti_al, p_clausole_dal) > 0 then
    raise exception 'Manca la data dell''asta';
  end if;
  if p_dichiarazioni_al::date > p_asta_il then
    raise exception 'Le dichiarazioni si chiudono entro il giorno dell''asta';
  end if;
  if p_contratti_al < p_asta_il then
    raise exception 'I contratti nuovi si dichiarano dopo l''asta';
  end if;
  if p_clausole_dal < p_asta_il or p_clausole_dal > make_date(p_stagione + 1, 6, 30) then
    raise exception 'Le clausole si scelgono dopo l''asta e decadono il 1° luglio';
  end if;
  update public.stagioni set asta_il = p_asta_il, dichiarazioni_al = p_dichiarazioni_al at time zone 'Europe/Rome',
    contratti_al = p_contratti_al, coppa = p_coppa, clausole_dal = p_clausole_dal where anno = p_stagione;
end $$;
grant execute on function public.stagione_calendario(int, date, timestamp, date, int, date) to authenticated;

alter table public.dichiarazioni_giocatori
  drop constraint dichiarazioni_come,
  add constraint dichiarazioni_come check (come in ('contratto', 'conferma', 'estivo', 'u21', 'svincolo', 'sostituto', 'clausola'));
comment on column public.dichiarazioni_giocatori.importo is
  'Il costo della conferma, il recupero dello svincolo, il prezzo del sostituto o la clausola, fissati all''invio';

create function interno.clausole_aperte() returns int
language sql stable set search_path = '' as $$
  select min(anno) from public.stagioni
  where stato <> 'chiusa' and (now() at time zone 'Europe/Rome')::date between clausole_dal and make_date(anno + 1, 6, 30)
$$;
comment on function interno.clausole_aperte is 'La stagione per cui si scelgono le clausole; vuoto se non si può';

-- I giocatori di proprietà con la loro clausola; importo vuoto per chi non aveva un FVM ad agosto.
create function interno.clausole_possibili(p_squadra int, p_stagione int) returns table (
  giocatore int, tesseramento int, fvm int, importo int
)
language sql stable set search_path = '' as $$
  select t.giocatore, t.id, f.valore, ceil(f.valore * interno.parametro(p_stagione, 'clausola_percento') / 100)::int
  from public.tesseramenti t
  left join (select x.giocatore, x.valore from public.fvm x join public.fotografie h on h.data = x.fotografia
    where h.momento = 'agosto' and extract(year from h.data) = p_stagione) f on f.giocatore = t.giocatore
  where t.squadra = p_squadra and t.al is null and coalesce(t.dal, '-infinity') <= (now() at time zone 'Europe/Rome')::date
$$;

create function public.clausole_giocatori() returns table (giocatore int, nome text, ruoli text[], serie_a text, fvm int, importo int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not accesso.attivo() then
    raise exception 'Serve un accesso attivo' using errcode = '42501';
  end if;
  if interno.clausole_aperte() is null then
    return;
  end if;
  return query select c.giocatore, g.nome, g.ruoli, g.serie_a, c.fvm, c.importo
    from interno.clausole_possibili(accesso.squadra(), interno.clausole_aperte()) c join public.giocatori g on g.id = c.giocatore
    order by g.nome;
end $$;
grant execute on function public.clausole_giocatori() to authenticated;

create function public.clausole_dichiara(p_giocatori int[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_mia int := accesso.squadra();
  v_stagione int := interno.clausole_aperte();
  v_quante int;
  v_scritte int;
  v_id int;
begin
  perform accesso.richiedi_squadra(v_mia);
  if v_stagione is null then
    raise exception 'Le clausole si scelgono dopo il mercato di gennaio, dal giorno deciso dal Triumvirato';
  end if;
  v_quante := interno.parametro(v_stagione, 'clausole_per_squadra');
  if (select count(distinct x) from unnest(p_giocatori) x) <> v_quante or cardinality(p_giocatori) <> v_quante then
    raise exception 'Scegli % giocatori', v_quante;
  end if;
  perform 1 from public.squadre where id = v_mia for update;
  if exists (select from public.dichiarazioni where tipo = 'clausole' and squadra = v_mia and stato = 'inviata') then
    raise exception 'C''è già una scelta che aspetta il Triumvirato: ritirala per cambiarla';
  end if;
  insert into public.dichiarazioni (tipo, squadra, stagione, autore, stato, inviata_il)
    values ('clausole', v_mia, v_stagione, (select auth.uid()), 'inviata', now()) returning id into v_id;
  insert into public.dichiarazioni_giocatori (dichiarazione, giocatore, tesseramento, come, importo)
    select v_id, giocatore, tesseramento, 'clausola', importo from interno.clausole_possibili(v_mia, v_stagione)
    where giocatore = any (p_giocatori) and importo is not null;
  get diagnostics v_scritte = row_count;
  if v_scritte <> v_quante then
    raise exception 'Uno dei giocatori non è più tuo o non aveva un FVM ad agosto: ricarica la pagina';
  end if;
  return v_id;
end $$;
grant execute on function public.clausole_dichiara(int[]) to authenticated;

-- Le clausole nuove prendono il posto di quelle di prima.
create function interno.approva_clausole(d public.dichiarazioni) returns void
language plpgsql set search_path = '' as $$
begin
  if exists (
    select tesseramento, importo from public.dichiarazioni_giocatori where dichiarazione = d.id
    except
    select tesseramento, importo from interno.clausole_possibili(d.squadra, d.stagione)
  ) then
    raise exception 'Un giocatore non è più della squadra, o il suo FVM è cambiato: respingi la scelta';
  end if;
  update public.dichiarazioni set stato = 'annullata'
    where tipo = 'clausole' and squadra = d.squadra and stagione = d.stagione and stato = 'approvata';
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
    when 'contratto' then perform interno.approva_contratto(d);
    when 'clausole' then perform interno.approva_clausole(d);
  end case;
  update public.dichiarazioni set stato = 'approvata', decisa_da = (select auth.uid()), decisa_il = now() where id = d.id;
end $$;
