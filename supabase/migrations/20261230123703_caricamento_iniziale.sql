-- Caricamento dei dati iniziali (attività 3.3). Si avvia solo dal database, mai dalle API.
-- Si può ripetere: con gli stessi dati non cambia niente, con dati aggiornati registra le differenze.
-- I dati non sono qui: la repository è pubblica.
--
-- p_dati: {
--   "stagione": 2026, "data": "giorno a cui si riferiscono le rose", "asta_il": "data del FVM di agosto",
--   "giocatori": [{"id", "nome", "reparto", "ruoli": [], "serie_a", "nato_il", "fvm", "squadra", "prezzo",
--                  "prestito_a", "prestito_al", "contratto_al"}],
--   "movimenti": [{"squadra", "data", "causale", "operazione", "descrizione", "importo"}],
--   "totali":    [{"squadra", "in_rosa", "portieri", "di_proprieta", "valore", "contratti", "saldo"}]
-- }
-- Se i totali non coincidono si ferma e non salva niente.

create function interno.carica_dati_iniziali(p_dati jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  v_stagione int := (p_dati->>'stagione')::int;
  v_data date := (p_dati->>'data')::date;
  v_asta date := (p_dati->>'asta_il')::date;
  v_primo boolean := not exists (select from public.tesseramenti);
  v_tesseramento int;
  v_squadra int;
  v_prestito_a int;
  r record;
begin
  if v_stagione is null or v_data is null or v_asta is null or p_dati->'totali' is null then
    raise exception 'Mancano stagione, data, asta_il o totali';
  end if;
  lock table public.tesseramenti, public.movimenti in share row exclusive mode;
  if exists (select from public.movimenti where autore is not null) then
    raise exception 'Nell''app ci sono già operazioni degli utenti: il caricamento le annullerebbe';
  end if;
  for r in
    select distinct x.nome from (
      select e->>'squadra' as nome from jsonb_array_elements((p_dati->'giocatori') || (p_dati->'movimenti') || (p_dati->'totali')) e
      union all select e->>'prestito_a' from jsonb_array_elements(p_dati->'giocatori') e where e->>'prestito_a' is not null
    ) x where x.nome is null or interno.trova_squadra(x.nome) is null
  loop
    raise exception 'Squadra non riconosciuta: %', coalesce(r.nome, 'nome vuoto');
  end loop;

  select max(e->>'nome') as nome into r from jsonb_array_elements(p_dati->'giocatori') e
    group by e->>'id' having count(*) > 1 limit 1;
  if found then
    raise exception 'Nei dati % compare due volte', r.nome;
  end if;

  update public.stagioni set asta_il = v_asta where anno = v_stagione;
  insert into public.fotografie (data, momento) values (v_asta, 'agosto') on conflict (data) do nothing;

  -- Chi non è più in nessuna rosa esce prima degli ingressi.
  update public.tesseramenti t set al = v_data where t.al is null
    and not exists (select from jsonb_array_elements(p_dati->'giocatori') e where (e->>'id')::int = t.giocatore);

  for r in
    select * from jsonb_to_recordset(p_dati->'giocatori') as x (
      id int, nome text, reparto text, ruoli text[], serie_a text, nato_il date, fvm int,
      squadra text, prezzo int, prestito_a text, prestito_al date, contratto_al date)
  loop
    v_squadra := interno.trova_squadra(r.squadra);
    insert into public.giocatori (id, nome, reparto, ruoli, serie_a, nato_il)
      values (r.id, r.nome, r.reparto, r.ruoli, r.serie_a, r.nato_il)
      on conflict (id) do update set nome = excluded.nome, reparto = excluded.reparto, ruoli = excluded.ruoli,
        serie_a = excluded.serie_a, nato_il = coalesce(excluded.nato_il, giocatori.nato_il);

    if r.fvm is not null then
      insert into public.fvm (fotografia, giocatore, valore) values (v_asta, r.id, r.fvm) on conflict do nothing;
      if (select valore from public.fvm where fotografia = v_asta and giocatore = r.id) <> r.fvm then
        raise exception 'Il FVM di % è diverso da quello già salvato', r.nome;
      end if;
    end if;

    -- Proprietà
    update public.tesseramenti set al = v_data where giocatore = r.id and al is null and squadra <> v_squadra;
    update public.tesseramenti set prezzo = r.prezzo where giocatore = r.id and al is null and prezzo <> r.prezzo;
    select id into v_tesseramento from public.tesseramenti where giocatore = r.id and al is null;
    if v_tesseramento is null then
      insert into public.tesseramenti (giocatore, squadra, prezzo, dal)
        values (r.id, v_squadra, r.prezzo, case when not v_primo then v_data end)
        returning id into v_tesseramento;
    end if;

    -- Prestito: quello in corso si chiude il giorno prima, se non c'è più o se va a un'altra squadra.
    v_prestito_a := interno.trova_squadra(r.prestito_a);
    update public.prestiti set al = v_data - 1
      where tesseramento = v_tesseramento and al >= v_data and squadra is distinct from v_prestito_a;
    if v_prestito_a is not null then
      update public.prestiti set al = r.prestito_al where tesseramento = v_tesseramento and al >= v_data;
      if not found then
        insert into public.prestiti (tesseramento, squadra, dal, al)
          values (v_tesseramento, v_prestito_a, case when not v_primo then v_data end, r.prestito_al);
      end if;
    end if;

    -- Contratto
    if r.contratto_al is null and exists (select from public.contratti where tesseramento = v_tesseramento) then
      raise exception 'Nei dati manca il contratto di %, che nell''app c''è', r.nome;
    elsif r.contratto_al is not null then
      update public.contratti set al = r.contratto_al where tesseramento = v_tesseramento;
      if not found then
        insert into public.contratti (tesseramento, dal, al)
          values (v_tesseramento, case when not v_primo then v_data end, r.contratto_al);
      end if;
    end if;
  end loop;

  -- Movimenti: non si cambiano, quindi di ogni voce si scrive solo ciò che manca per arrivare all'importo giusto.
  insert into public.movimenti (stagione, squadra, data, causale, operazione, descrizione, importo)
  select v_stagione, squadra, data, causale, operazione,
    case when bool_or(presente) then 'Aggiornamento: ' else '' end || max(descrizione), sum(importo)
  from (
    select interno.trova_squadra(x.squadra) as squadra, x.data, x.causale, x.operazione, x.descrizione, x.importo, false as presente
    from jsonb_to_recordset(p_dati->'movimenti') as x (
      squadra text, data date, causale text, operazione text, descrizione text, importo int)
    union all
    select m.squadra, m.data, m.causale, m.operazione, regexp_replace(m.descrizione, '^Aggiornamento: ', ''), -m.importo, true
    from public.movimenti m where m.stagione = v_stagione
  ) v
  group by squadra, data, causale, operazione
  having sum(importo) <> 0
  order by data, operazione, squadra;

  -- Controllo finale: o tutto coincide o non resta niente.
  for r in
    with rosa as (
      select t.squadra as proprietaria, coalesce(p.squadra, t.squadra) as squadra, g.reparto, t.prezzo,
        exists (select from public.contratti c where c.tesseramento = t.id and c.al >= v_data) as contratto
      from public.tesseramenti t
      join public.giocatori g on g.id = t.giocatore
      left join public.prestiti p on p.tesseramento = t.id and p.al >= v_data
      where t.al is null
    ), trovati as (
      select s.id, s.nome, jsonb_build_object(
        'in_rosa', (select count(*) from rosa where squadra = s.id),
        'portieri', (select count(*) from rosa where squadra = s.id and reparto = 'P'),
        'di_proprieta', (select count(*) from rosa where proprietaria = s.id),
        'valore', (select coalesce(sum(prezzo), 0) from rosa where proprietaria = s.id),
        'contratti', (select count(*) from rosa where proprietaria = s.id and contratto),
        'saldo', (select coalesce(sum(importo), 0) from public.movimenti where squadra = s.id and stagione = v_stagione)
      ) as valori
      from public.squadre s
    )
    select t.nome, t.valori, e - 'squadra' as attesi
    from trovati t left join jsonb_array_elements(p_dati->'totali') e on interno.trova_squadra(e->>'squadra') = t.id
    where t.valori is distinct from e - 'squadra'
  loop
    raise exception 'I totali di % non coincidono: attesi %, trovati %', r.nome, r.attesi, r.valori;
  end loop;
end $$;
