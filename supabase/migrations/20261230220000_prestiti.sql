-- Prestiti (attività 5.8, regolamento 13.5). Condizioni e pagamenti futuri, invece, sono un testo libero con un giorno
-- in cui controllare se si sono verificati: riscatti, recompra e proroghe si scrivono lì.

alter table public.trattative
  add column condizioni text check (condizioni = btrim(condizioni) and condizioni <> ''),
  add column controllo_il date,
  add constraint trattative_condizioni check (
    codice is not null or stato = 'bozza' or (condizioni is null) = (controllo_il is null)
  );
comment on column public.trattative.condizioni is 'Condizioni e pagamenti futuri, come li hanno scritti le squadre';
comment on column public.trattative.controllo_il is 'Il giorno in cui controllare se le condizioni si sono verificate';

alter table public.trattative_giocatori add column prestito_al date;
comment on column public.trattative_giocatori.prestito_al is 'Ultimo giorno di prestito; vuoto se passa a titolo definitivo';

alter table public.prestiti
  add column trattativa int references public.trattative,
  add column interrotto_il date;
comment on column public.prestiti.trattativa is 'Vuota per un prestito arrivato da un file';
comment on column public.prestiti.interrotto_il is 'Il giocatore ha lasciato la Serie A prima della fine';
create index prestiti_trattativa on public.prestiti (trattativa);

drop function public.trattativa_salva(int, int, int, date, jsonb, jsonb);
create function public.trattativa_salva(
  p_trattativa int, p_crediti_proponente int, p_crediti_altra int, p_effetto_il date, p_giocatori jsonb,
  p_condizioni text default null, p_controllo_il date default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.trattative := interno.mia_bozza(p_trattativa);
begin
  if p_crediti_proponente is null or p_crediti_altra is null or least(p_crediti_proponente, p_crediti_altra) < 0 then
    raise exception 'I crediti sono un numero intero, da zero in su';
  end if;
  if exists (select from jsonb_to_recordset(p_giocatori) as x (da int) where da is null or da not in (t.proponente, t.altra)) then
    raise exception 'Un giocatore può cederlo solo una delle due squadre';
  end if;
  update public.trattative set crediti_proponente = p_crediti_proponente, crediti_altra = p_crediti_altra, effetto_il = p_effetto_il,
    condizioni = nullif(btrim(p_condizioni), ''), controllo_il = p_controllo_il
    where id = t.id;
  delete from public.trattative_giocatori g where g.trattativa = t.id
    and not exists (select from jsonb_to_recordset(p_giocatori) as x (giocatore int, da int)
      where x.giocatore = g.giocatore and x.da = g.da);
  insert into public.trattative_giocatori as g (trattativa, giocatore, da, prestito_al)
    select t.id, x.giocatore, x.da, x.prestito_al
      from jsonb_to_recordset(p_giocatori) as x (giocatore int, da int, prestito_al date)
    on conflict (trattativa, giocatore) do update set prestito_al = excluded.prestito_al
      where g.prestito_al is distinct from excluded.prestito_al;
end $$;
grant execute on function public.trattativa_salva(int, int, int, date, jsonb, text, date) to authenticated;

-- Come prima, con in più i prestiti.
create or replace function interno.controlla_giocatori(t public.trattative) returns void
language plpgsql set search_path = '' as $$
declare r record;
begin
  for r in
    select g.nome, s.nome as squadra, tt.squadra is not distinct from x.da as suo, tt.dal,
      x.prestito_al, p.al as in_prestito_al, p.dal as in_prestito_dal, p.squadra as in_prestito_a
    from public.trattative_giocatori x
    join public.giocatori g on g.id = x.giocatore
    join public.squadre s on s.id = x.da
    left join public.tesseramenti tt on tt.giocatore = x.giocatore and tt.al is null
    left join lateral (
      select * from public.prestiti where tesseramento = tt.id and al >= t.effetto_il order by al desc limit 1
    ) p on true
    where x.trattativa = t.id
    order by g.nome
  loop
    if not r.suo then
      raise exception '% non è più di %: toglilo dalla trattativa', r.nome, r.squadra;
    end if;
    if r.prestito_al <= t.effetto_il then
      raise exception 'Il prestito di % finisce prima di cominciare: controlla le date', r.nome;
    end if;
    -- Chi lo ha in prestito può comprarlo prima della fine: è un riscatto. Gli altri aspettano che torni.
    if r.in_prestito_al is not null and (r.prestito_al is not null or r.in_prestito_a not in (t.proponente, t.altra)
        or r.in_prestito_dal >= t.effetto_il) then
      raise exception '% è in prestito fino al %: scegli una data di effetto successiva', r.nome,
        to_char(r.in_prestito_al, 'DD/MM/YYYY');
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
  if t.condizioni is not null and t.controllo_il is null then
    raise exception 'Manca il giorno in cui controllare le condizioni';
  end if;
  if t.condizioni is not null and t.controllo_il < t.effetto_il then
    raise exception 'Le condizioni si controllano dopo la data di effetto';
  end if;
  perform interno.controlla_giocatori(t);
  update public.trattative set stato = 'proposta', sessione = v_sessione, proposta_il = now(),
    controllo_il = case when t.condizioni is not null then t.controllo_il end where id = t.id;
end $$;

create or replace function public.trattativa_ritira(p_trattativa int, p_correggi boolean default false) returns int
language plpgsql security definer set search_path = '' as $$
declare
  t public.trattative;
  v_id int;
begin
  select * into t from public.trattative where id = p_trattativa and stato <> 'bozza' for update;
  if not found then
    raise exception 'Questa trattativa non esiste';
  end if;
  perform accesso.richiedi_squadra(t.proponente);
  if t.stato <> 'proposta' then
    raise exception 'Questa trattativa è già stata %: non si può più ritirare', t.stato;
  end if;
  update public.trattative set stato = 'annullata' where id = t.id;
  if p_correggi then
    insert into public.trattative (proponente, altra, crediti_proponente, crediti_altra, effetto_il, condizioni, controllo_il, autore)
      values (t.proponente, t.altra, t.crediti_proponente, t.crediti_altra, t.effetto_il, t.condizioni, t.controllo_il,
        (select auth.uid()))
      returning id into v_id;
    insert into public.trattative_giocatori (trattativa, giocatore, da, prestito_al)
      select v_id, giocatore, da, prestito_al from public.trattative_giocatori where trattativa = t.id;
  end if;
  return v_id;
end $$;

create or replace function public.trattativa_approva(p_trattativa int, p_ufficiale boolean) returns void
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

  -- Chi va in prestito resta della sua squadra, con prezzo e contratto.
  insert into public.prestiti (tesseramento, squadra, dal, al, trattativa)
    select tt.id, case x.da when t.proponente then t.altra else t.proponente end, t.effetto_il, x.prestito_al, t.id
    from public.trattative_giocatori x join public.tesseramenti tt on tt.giocatore = x.giocatore and tt.al is null
    where x.trattativa = t.id and x.prestito_al is not null;
  -- Chi era in prestito e viene riscattato non lo è più.
  update public.prestiti p set al = t.effetto_il - 1
    from public.trattative_giocatori x join public.tesseramenti tt on tt.giocatore = x.giocatore and tt.al is null
    where x.trattativa = t.id and x.prestito_al is null and p.tesseramento = tt.id and p.al >= t.effetto_il;

  -- Il prezzo segue il giocatore. Il contratto resta sul tesseramento chiuso, quindi decade.
  for r in
    update public.tesseramenti tt set al = t.effetto_il
    from public.trattative_giocatori x
    where x.trattativa = t.id and x.prestito_al is null and tt.giocatore = x.giocatore and tt.al is null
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

-- Le condizioni divise per tipo della 5.7: nessuno le ha ancora usate.
drop function interno.condizioni_scrivi(public.trattative, jsonb);
drop table public.condizioni;

-- Il giocatore lascia la Serie A prima della fine del prestito: torna parte del costo oppure arriva un sostituto.
create function public.prestito_interrompi(
  p_prestito int, p_data date, p_costo int default null, p_sostituto int default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
  p public.prestiti;
  tt public.tesseramenti;
  g public.giocatori;
  s record;
  v_rimborso int;
begin
  perform accesso.richiedi_triumvirato();
  lock table public.tesseramenti, public.prestiti in share row exclusive mode;
  select * into p from public.prestiti where id = p_prestito;
  if not found or p.al < v_oggi or p.interrotto_il is not null then
    raise exception 'Questo prestito non è più in corso';
  end if;
  select * into tt from public.tesseramenti where id = p.tesseramento;
  if accesso.squadra() in (tt.squadra, p.squadra) then
    raise exception 'È un prestito della tua squadra: serve un altro membro del Triumvirato';
  end if;
  if p_data is null or p_data > v_oggi or p_data < p.dal then
    raise exception 'La data deve essere tra l''inizio del prestito e oggi';
  end if;
  if num_nonnulls(p_costo, p_sostituto) <> 1 or p_costo < 0 then
    raise exception 'Indica il costo del prestito oppure il sostituto';
  end if;
  select * into g from public.giocatori where id = tt.giocatore;
  perform set_config('interno.motivo', 'Prestito interrotto: ' || g.nome, true);
  update public.prestiti set al = p_data, interrotto_il = p_data where id = p.id;

  if p_sostituto is null then
    v_rimborso := ceil(p_costo * interno.parametro(v_stagione, 'prestito_interrotto_percento') / 100);
    insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, autore)
    select v_stagione, x.squadra, p_data, 'trattativa', g.nome || ', prestito interrotto', x.importo,
      coalesce((select coalesce(codice, 'Trattativa ' || id) from public.trattative where id = p.trattativa), 'Prestito ' || p.id),
      (select auth.uid())
    from (values (p.squadra, v_rimborso), (tt.squadra, -v_rimborso)) as x (squadra, importo) where x.importo <> 0;
    return;
  end if;

  select y.nome, y.ruoli, z.id as tesseramento, z.squadra, z.dal into s
    from public.giocatori y left join public.tesseramenti z on z.giocatore = y.id and z.al is null where y.id = p_sostituto;
  if s.squadra is distinct from tt.squadra or s.dal > v_oggi or p_sostituto = g.id then
    raise exception 'Il sostituto deve essere un altro giocatore di chi lo aveva prestato';
  end if;
  if not s.ruoli && g.ruoli then
    raise exception '% non ha un ruolo in comune con %', s.nome, g.nome;
  end if;
  begin
    insert into public.prestiti (tesseramento, squadra, dal, al, trattativa)
      values (s.tesseramento, p.squadra, v_oggi, p.al, p.trattativa);
  exception when exclusion_violation then
    raise exception '% è già in prestito', s.nome;
  end;
end $$;
grant execute on function public.prestito_interrompi(int, date, int, int) to authenticated;
