-- Approvazione, effetto e correzione dei crediti di una trattativa (attività 5.6).
-- All'approvazione i passaggi si scrivono subito con la data di effetto: rose e budget guardano le date,
-- quindi il giorno stabilito cambiano da soli.

-- Le trattative di prima dell'app: non hanno sessione, autore e, a volte, nemmeno la data.
alter table public.trattative
  add column codice text unique check (codice = btrim(codice) and codice <> ''),
  alter column autore drop not null,
  drop constraint trattative_check1,
  add constraint trattative_completa check (
    stato = 'bozza' and autore is not null and codice is null
    or codice is not null
    or sessione is not null and effetto_il is not null and proposta_il is not null and autore is not null
  );
comment on column public.trattative.codice is 'Solo per quelle caricate con i dati iniziali: è lo stesso dei loro movimenti';

alter table public.trattative_passaggi add column nota text;
comment on column public.trattative_passaggi.nota is 'Il motivo, per una trattativa respinta';

create or replace function interno.segna_passaggio() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.trattative_passaggi (trattativa, stato, autore, nota) values (new.id, new.stato, (select auth.uid()),
    case when new.stato = 'respinta' then nullif(current_setting('interno.motivo', true), '') end);
  return null;
end $$;

-- Il tesseramento aperto è l'ultimo già deciso, anche se comincia più avanti: chi è promesso a un'altra
-- squadra non si cede due volte.
create function interno.controlla_giocatori(t public.trattative) returns void
language plpgsql set search_path = '' as $$
declare r record;
begin
  for r in
    select g.nome, s.nome as squadra, tt.squadra is not distinct from x.da as suo, tt.dal,
      exists (select from public.prestiti p where p.tesseramento = tt.id and p.al >= t.effetto_il) as prestato
    from public.trattative_giocatori x
    join public.giocatori g on g.id = x.giocatore
    join public.squadre s on s.id = x.da
    left join public.tesseramenti tt on tt.giocatore = x.giocatore and tt.al is null
    where x.trattativa = t.id
    order by g.nome
  loop
    if not r.suo then
      raise exception '% non è più di %: toglilo dalla trattativa', r.nome, r.squadra;
    end if;
    if r.prestato then
      raise exception '% è in prestito: per ora non si può scambiare', r.nome;
    end if;
    if r.dal > t.effetto_il then
      raise exception '% arriva a % solo dopo la data di effetto', r.nome, r.squadra;
    end if;
  end loop;
end $$;

create or replace function public.trattativa_proponi(p_trattativa int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  t public.trattative := interno.mia_bozza(p_trattativa);
  v_sessione int := interno.richiedi_mercato_aperto();
begin
  if t.effetto_il is null then
    raise exception 'Manca la data di effetto';
  end if;
  if t.effetto_il < v_oggi then
    raise exception 'La data di effetto è già passata';
  end if;
  if not exists (select from public.trattative_giocatori where trattativa = t.id) then
    raise exception 'Scegli almeno un giocatore';
  end if;
  perform interno.controlla_giocatori(t);
  update public.trattative set stato = 'proposta', sessione = v_sessione, proposta_il = now() where id = t.id;
end $$;

-- La trattativa su cui un membro del Triumvirato può decidere, bloccata fino a fine operazione.
create function interno.trattativa_da_decidere(p_trattativa int, p_stato text) returns public.trattative
language plpgsql set search_path = '' as $$
declare t public.trattative;
begin
  perform accesso.richiedi_triumvirato();
  select * into t from public.trattative where id = p_trattativa and stato <> 'bozza' for update;
  if not found then
    raise exception 'Questa trattativa non esiste';
  end if;
  if accesso.squadra() in (t.proponente, t.altra) then
    raise exception 'È una trattativa della tua squadra: serve un altro membro del Triumvirato';
  end if;
  if t.stato <> p_stato then
    raise exception 'Questa trattativa è %: ricarica la pagina', t.stato;
  end if;
  return t;
end $$;

-- Un movimento per squadra, sempre insieme. p_importo: crediti che entrano al proponente.
create function interno.movimenti_trattativa(t public.trattative, p_importo int, p_data date, p_descrizione text)
returns void
language sql set search_path = '' as $$
  insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, autore)
  select (select anno from public.stagioni where stato = 'in_corso'), x.squadra, p_data, 'trattativa', p_descrizione,
    x.importo, coalesce(t.codice, 'Trattativa ' || t.id), (select auth.uid())
  from (values (t.proponente, p_importo), (t.altra, -p_importo)) as x (squadra, importo)
  where x.importo <> 0
$$;

create function public.trattativa_approva(p_trattativa int, p_ufficiale boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trattative := interno.trattativa_da_decidere(p_trattativa, 'proposta');
  r record;
begin
  if p_ufficiale is not true then
    raise exception 'Prima va ufficializzata su WhatsApp';
  end if;
  lock table public.tesseramenti, public.prestiti in share row exclusive mode;
  perform interno.controlla_giocatori(t);
  perform set_config('interno.motivo', 'Trattativa ' || t.id, true);

  -- Il prezzo segue il giocatore. Il contratto resta sul tesseramento chiuso, quindi decade.
  for r in
    update public.tesseramenti tt set al = t.effetto_il
    from public.trattative_giocatori x
    where x.trattativa = t.id and tt.giocatore = x.giocatore and tt.al is null
    returning tt.giocatore, tt.squadra, tt.prezzo
  loop
    insert into public.tesseramenti (giocatore, squadra, prezzo, dal)
      values (r.giocatore, case r.squadra when t.proponente then t.altra else t.proponente end, r.prezzo, t.effetto_il);
  end loop;

  perform interno.movimenti_trattativa(t, t.crediti_altra - t.crediti_proponente, t.effetto_il,
    (select string_agg(g.nome, ', ' order by x.da <> t.proponente, g.nome)
      from public.trattative_giocatori x join public.giocatori g on g.id = x.giocatore where x.trattativa = t.id));
  update public.trattative set stato = 'approvata' where id = t.id;
end $$;
grant execute on function public.trattativa_approva(int, boolean) to authenticated;

create function public.trattativa_respingi(p_trattativa int, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.trattative := interno.trattativa_da_decidere(p_trattativa, 'proposta');
begin
  if coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Scrivi il motivo';
  end if;
  perform set_config('interno.motivo', btrim(p_motivo), true);
  update public.trattative set stato = 'respinta' where id = t.id;
end $$;
grant execute on function public.trattativa_respingi(int, text) to authenticated;

-- Importi giusti al posto di quelli registrati, anche per uno scambio alla pari. I movimenti già scritti
-- restano: se ne aggiungono due con la differenza.
create function public.trattativa_correggi_crediti(
  p_trattativa int, p_crediti_proponente int, p_crediti_altra int, p_motivo text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  t public.trattative := interno.trattativa_da_decidere(p_trattativa, 'approvata');
  v_differenza int;
begin
  if p_crediti_proponente is null or p_crediti_altra is null or least(p_crediti_proponente, p_crediti_altra) < 0 then
    raise exception 'I crediti sono un numero intero, da zero in su';
  end if;
  if coalesce(btrim(p_motivo), '') = '' then
    raise exception 'Scrivi il motivo della correzione';
  end if;
  v_differenza := (p_crediti_altra - p_crediti_proponente) - (t.crediti_altra - t.crediti_proponente);
  if v_differenza = 0 then
    raise exception 'I crediti sono già questi';
  end if;
  perform set_config('interno.motivo', btrim(p_motivo), true);
  perform interno.movimenti_trattativa(t, v_differenza, greatest(v_oggi, t.effetto_il), 'Correzione: ' || btrim(p_motivo));
  update public.trattative set crediti_proponente = p_crediti_proponente, crediti_altra = p_crediti_altra where id = t.id;
end $$;
grant execute on function public.trattativa_correggi_crediti(int, int, int, text) to authenticated;
