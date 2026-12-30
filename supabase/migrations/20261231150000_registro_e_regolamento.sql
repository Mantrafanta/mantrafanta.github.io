-- Registro e regolamento da consultare (attività 8.5, specifiche capitoli 3 e 5).
-- Le tabelle grezze di interno.registro restano chiuse: qui si raccontano le operazioni, una riga ciascuna.

create function interno.giorno(p_data text) returns text
language sql immutable set search_path = '' as $$ select to_char(p_data::date, 'DD/MM/YYYY') $$;
create function interno.nome_stagione(p_anno text) returns text
language sql stable set search_path = '' as $$ select nome from public.stagioni where anno = p_anno::int $$;
create function interno.nome_squadra(p_squadra text) returns text
language sql stable set search_path = '' as $$ select nome from public.squadre where id = p_squadra::int $$;

create function interno.valore_parametro(d public.parametri_definizioni, p_valore text) returns text
language sql immutable set search_path = '' as $$
  select replace(trim_scale(case when d.unita = 'centesimi' then p_valore::numeric / 100 else p_valore::numeric end)::text, '.', ',')
    || case d.unita when 'centesimi' then ' €' when 'percento' then '%' else ' ' || d.unita end
$$;
create function interno.ruoli_utente(p_utente jsonb) returns text
language sql stable set search_path = '' as $$
  select concat_ws(', ', coalesce(interno.nome_squadra(p_utente->>'squadra'), 'senza squadra'),
    case when (p_utente->>'triumvirato')::boolean then 'Triumvirato' end, case when (p_utente->>'admin')::boolean then 'admin' end,
    case when (p_utente->>'sospeso')::boolean then 'sospeso' end)
$$;

-- Ogni modifica con un autore, raggruppata per operazione. Non compaiono le bozze, le dichiarazioni non ancora
-- approvate né ciò che un'operazione scrive di conseguenza: di un file caricato c'è il file, non ogni giocatore.
create function interno.operazioni() returns table (
  id bigint, quando timestamptz, autore uuid, tipo text, titolo text, testo text, prima text, dopo text, motivo text,
  squadre int[], cosa text, oggetto int
) language sql stable set search_path = '' as $$
  with r as (select * from interno.registro where autore is not null),
  -- Le operazioni che toccano tutte le squadre insieme: una riga per volta.
  insieme as (
    select min(r.id) as id, r.quando, r.autore, r.tabella,
      bool_or(r.azione = 'insert') as scritte, bool_or(r.azione = 'delete') as tolte, bool_or(r.azione = 'update') as cambiate,
      max(coalesce(r.dopo, r.prima)->>'stagione') as stagione, max(coalesce(r.dopo, r.prima)->>'momento') as momento, max(r.motivo) as motivo
    from r where r.tabella in ('nba', 'fpf', 'dati_leghe', 'crediti_leghe', 'aste_paganti')
    group by r.quando, r.autore, r.tabella
  )
  -- Trattative
  select r.id, r.quando, r.autore, 'trattative', 'Trattativa ' || (r.dopo->>'stato'), interno.riassunto_trattativa((r.dopo->>'id')::int),
    null, null, case when r.dopo->>'stato' = 'respinta' then r.motivo end,
    array[(r.dopo->>'proponente')::int, (r.dopo->>'altra')::int], 'trattativa', (r.dopo->>'id')::int
  from r where r.tabella = 'trattative' and r.dopo->>'stato' <> 'bozza' and r.prima->>'stato' is distinct from r.dopo->>'stato'
    and not (r.dopo->>'stato' = 'annullata' and r.prima->>'stato' = 'bozza')
  union all
  select r.id, r.quando, r.autore, 'trattative', 'Crediti di una trattativa corretti', interno.riassunto_trattativa((r.dopo->>'id')::int),
    format('%s cr e %s cr', r.prima->>'crediti_proponente', r.prima->>'crediti_altra'),
    format('%s cr e %s cr', r.dopo->>'crediti_proponente', r.dopo->>'crediti_altra'), r.motivo,
    array[(r.dopo->>'proponente')::int, (r.dopo->>'altra')::int], 'trattativa', (r.dopo->>'id')::int
  from r where r.tabella = 'trattative' and r.azione = 'update' and r.prima->>'stato' = 'approvata' and r.dopo->>'stato' = 'approvata'
    and (r.prima->'crediti_proponente', r.prima->'crediti_altra') is distinct from (r.dopo->'crediti_proponente', r.dopo->'crediti_altra')
  union all
  select r.id, r.quando, r.autore, 'trattative', 'Condizioni controllate', r.dopo->>'testo', null,
    case when r.dopo->>'importo' is not null then format('%s paga %s cr', interno.nome_squadra(r.dopo->>'paga'), r.dopo->>'importo') end,
    null, array[t.proponente, t.altra], 'trattativa', t.id
  from r join public.trattative t on t.id = (r.dopo->>'trattativa')::int where r.tabella = 'trattative_esiti' and r.azione = 'insert'
  union all
  select r.id, r.quando, r.autore, 'trattative', 'Prestito interrotto', g.nome, 'fino al ' || interno.giorno(r.prima->>'al'),
    'finito il ' || interno.giorno(r.dopo->>'al'), null, array[t.squadra, (r.dopo->>'squadra')::int], 'giocatore', g.id
  from r join public.tesseramenti t on t.id = (r.dopo->>'tesseramento')::int join public.giocatori g on g.id = t.giocatore
  where r.tabella = 'prestiti' and r.azione = 'update' and r.prima->>'interrotto_il' is null and r.dopo->>'interrotto_il' is not null

  -- Dichiarazioni: solo quando diventano pubbliche, o smettono di esserlo.
  union all
  select r.id, r.quando, r.autore, 'dichiarazioni',
    case r.dopo->>'tipo' when 'estiva' then 'Dichiarazione estiva ' when 'contratto' then 'Contratto nuovo ' else 'Clausole rescissorie ' end
      || case when r.dopo->>'stato' <> 'approvata' then case when r.dopo->>'tipo' = 'contratto' then 'riaperto' when r.dopo->>'tipo' = 'estiva' then 'riaperta' else 'riaperte' end
        when r.dopo->>'tipo' = 'contratto' then 'approvato' when r.dopo->>'tipo' = 'estiva' then 'approvata' else 'approvate' end,
    -- I giocatori di quella estiva possono cambiare dopo una riapertura: qui non si anticipano.
    concat_ws(', ', interno.nome_squadra(r.dopo->>'squadra'), case r.dopo->>'tipo' when 'contratto' then
      (select g.nome || ', ' || (r.dopo->>'anni') || ' ANNI' from public.dichiarazioni_giocatori y join public.giocatori g on g.id = y.giocatore
        where y.dichiarazione = (r.dopo->>'id')::int limit 1) when 'estiva' then 'stagione ' || interno.nome_stagione(r.dopo->>'stagione') end),
    null, null, case when r.dopo->>'stato' <> 'approvata' then r.motivo end, array[(r.dopo->>'squadra')::int],
    case when r.dopo->>'stato' = 'approvata' then 'richiesta' end, (r.dopo->>'id')::int
  from r where r.tabella = 'dichiarazioni' and r.azione = 'update'
    and (r.prima->>'stato' = 'approvata') <> (r.dopo->>'stato' = 'approvata')

  -- Crediti
  union all
  select r.id, r.quando, r.autore, 'crediti', r.dopo->>'descrizione', interno.nome_squadra(r.dopo->>'squadra'), null,
    case when (r.dopo->>'importo')::int > 0 then '+' else '' end || (r.dopo->>'importo') || ' cr', null, array[(r.dopo->>'squadra')::int], 'bilancio', (r.dopo->>'squadra')::int
  from r where r.tabella = 'movimenti' and r.azione = 'insert' and r.dopo->>'causale' in ('coppa', 'ulmi', 'multa', 'rettifica')
  union all
  select i.id, i.quando, i.autore, 'crediti',
    case i.tabella
      when 'nba' then 'NBA' || case when i.scritte then ' confermato' else ' annullato' end
      when 'fpf' then 'FPF e fattore casa' || case when i.scritte then ' confermati' else ' annullati' end
      when 'dati_leghe' then 'Dati da Leghe' || case when i.scritte or i.cambiate then ' confermati' else ' annullati' end
      else 'Crediti letti su Leghe' || case when i.scritte or i.cambiate then '' else ', annullati' end end,
    concat_ws(', ', 'Tutte le squadre', 'stagione ' || interno.nome_stagione(i.stagione), i.momento),
    null, null, i.motivo, '{}', null, null
  from insieme i where i.tabella <> 'aste_paganti'

  -- Euro
  union all
  select r.id, r.quando, r.autore, 'euro',
    case when r.dopo->>'corregge' is not null then 'Pagamento corretto'
      else case r.dopo->>'tipo' when 'versamento' then 'Versamento' when 'rimborso' then 'Rimborso' else 'Premio pagato' end end,
    concat_ws(', ', interno.nome_squadra(r.dopo->>'squadra'), r.dopo->>'nota'), null,
    replace(to_char((r.dopo->>'importo')::numeric / 100, 'FM999999990.00'), '.', ',') || ' €', null, array[(r.dopo->>'squadra')::int], 'cassa', null
  from r where r.tabella = 'cassa' and r.azione = 'insert'
  union all
  select i.id, i.quando, i.autore, 'euro', 'Squadre che pagano le aste', 'Stagione ' || interno.nome_stagione(i.stagione), null, null, null, '{}', 'cassa', null
  from insieme i where i.tabella = 'aste_paganti'

  -- File
  union all
  select r.id, r.quando, r.autore, 'file',
    case r.dopo->>'tipo' when 'lista' then 'Lista calciatori' when 'rose' then 'Rose' else 'Classifica' end
      || case when r.azione = 'insert' then ': file caricato' else ': caricamento annullato' end,
    r.dopo->>'file', null, null, null, '{}', null, null
  from r where r.tabella = 'caricamenti' and (r.azione = 'insert' or r.prima->>'annullato_il' is null and r.dopo->>'annullato_il' is not null)

  -- Stagione
  union all
  select r.id, r.quando, r.autore, 'stagione', case when r.azione = 'insert' then 'Fase chiusa' else 'Fase riaperta' end,
    e.nome || ', stagione ' || interno.nome_stagione(x.riga->>'stagione'), null, null, case when r.azione = 'delete' then r.motivo end, '{}', null, null
  from r cross join lateral (select coalesce(r.dopo, r.prima) as riga) x
  cross join lateral (select f.nome from interno.fasi_elenco((x.riga->>'stagione')::int) f where f.fase = x.riga->>'fase') e
  where r.tabella = 'fasi' and r.azione in ('insert', 'delete')
  union all
  select r.id, r.quando, r.autore, 'stagione', 'Voce segnata a posto', e.nome, null, null, r.dopo->>'motivo', '{}', null, null
  from r cross join lateral (select f.nome from interno.fasi_elenco((r.dopo->>'stagione')::int) f where f.fase = r.dopo->>'fase') e
  where r.tabella = 'fasi_eccezioni' and r.azione = 'insert'
  union all
  select r.id, r.quando, r.autore, 'stagione',
    'Sessione di mercato ' || case r.azione when 'insert' then 'creata' when 'update' then 'cambiata' else 'eliminata' end,
    coalesce(r.dopo, r.prima)->>'nome',
    case when r.prima is not null then concat_ws(' al ', interno.giorno(r.prima->>'dal'), interno.giorno(r.prima->>'al')) end,
    case when r.dopo is not null then concat_ws(' al ', interno.giorno(r.dopo->>'dal'), interno.giorno(r.dopo->>'al')) end,
    null, '{}', null, null
  from r where r.tabella = 'sessioni'
  union all
  select r.id, r.quando, r.autore, 'stagione', d.titolo, 'Stagione ' || (r.dopo->>'nome'), coalesce(d.prima, 'nessuna'), coalesce(d.dopo, 'nessuna'), null, '{}', null, null
  from r cross join lateral (
    select string_agg(n.nome, ', ' order by n.posto) as titolo, string_agg(n.prima, ', ' order by n.posto) as prima, string_agg(n.dopo, ', ' order by n.posto) as dopo
    from (values
      (1, 'Data dell''asta', interno.giorno(r.prima->>'asta_il'), interno.giorno(r.dopo->>'asta_il')),
      (2, 'Termine delle dichiarazioni', to_char((r.prima->>'dichiarazioni_al')::timestamptz at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI'),
        to_char((r.dopo->>'dichiarazioni_al')::timestamptz at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI')),
      (3, 'Termine dei contratti nuovi', interno.giorno(r.prima->>'contratti_al'), interno.giorno(r.dopo->>'contratti_al')),
      (4, 'Primo giorno per le clausole', interno.giorno(r.prima->>'clausole_dal'), interno.giorno(r.dopo->>'clausole_dal')),
      (5, 'Vincitrice della Coppa', interno.nome_squadra(r.prima->>'coppa'), interno.nome_squadra(r.dopo->>'coppa'))
    ) n (posto, nome, prima, dopo) where n.prima is distinct from n.dopo
  ) d where r.tabella = 'stagioni' and r.azione = 'update' and d.titolo is not null
  union all
  select r.id, r.quando, r.autore, 'stagione', 'Stagione preparata', r.dopo->>'nome', null, null, null, '{}', null, null
  from r where r.tabella = 'stagioni' and r.azione = 'insert'

  -- Impostazioni
  union all
  select r.id, r.quando, r.autore, 'impostazioni', d.nome, 'Stagione ' || interno.nome_stagione(r.dopo->>'stagione'),
    interno.valore_parametro(d, r.prima->>'valore'), interno.valore_parametro(d, r.dopo->>'valore'), r.motivo, '{}', null, null
  from r join public.parametri_definizioni d on d.chiave = r.dopo->>'chiave' where r.tabella = 'parametri' and r.azione = 'update'
  union all
  select r.id, r.quando, r.autore, 'impostazioni', 'Squadra rinominata', null, r.prima->>'nome', r.dopo->>'nome', null, array[(r.dopo->>'id')::int], null, null
  from r where r.tabella = 'squadre' and r.azione = 'update'
  union all
  select r.id, r.quando, r.autore, 'impostazioni', case r.azione when 'insert' then 'Nuovo accesso' when 'update' then 'Accesso cambiato' else 'Accesso tolto' end,
    coalesce(r.dopo, r.prima)->>'nome', case when r.azione = 'update' then interno.ruoli_utente(r.prima) end,
    case when r.dopo is not null then interno.ruoli_utente(r.dopo) end, null,
    array_remove(array[(coalesce(r.dopo, r.prima)->>'squadra')::int], null), null, null
  from r where r.tabella = 'utenti'
  union all
  select r.id, r.quando, r.autore, 'impostazioni', 'Regolamento ' || case when r.azione = 'insert' then 'caricato' else 'aggiornato' end,
    'Stagione ' || interno.nome_stagione(r.dopo->>'stagione'), null, null, null, '{}', 'regolamento', null
  from r where r.tabella = 'regolamenti' and r.azione <> 'delete'

  -- Senza autore: modifiche fatte direttamente nel database, come i dati iniziali. Una riga per volta.
  union all
  select min(g.id), g.quando, null, 'database', 'Modifica fatta direttamente nel database', string_agg(g.nome || ': ' || g.quanti, ', ' order by g.quanti desc, g.nome),
    null, null, null, '{}', null, null
  from (
    select min(q.id) as id, q.quando, count(*) as quanti, replace(q.tabella, '_', ' ') as nome
    from interno.registro q where q.autore is null group by q.quando, q.tabella
  ) g group by g.quando
$$;

-- Una pagina del registro, dalla più recente. Il numero dell'ultima riga letta serve a chiedere la pagina dopo.
create function public.registro_leggi(
  p_prima_di bigint default null, p_squadra int default null, p_tipo text default null, p_persona uuid default null,
  p_dal date default null, p_al date default null, p_quante int default 50
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not accesso.attivo() then
    raise exception 'Serve un accesso attivo' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) - 'autore' - 'squadre' order by x.id desc), '[]') from (
      select o.*, u.nome as chi from interno.operazioni() o left join public.utenti u on u.id = o.autore
      where (p_prima_di is null or o.id < p_prima_di) and (p_squadra is null or p_squadra = any(o.squadre))
        and (p_tipo is null or o.tipo = p_tipo) and (p_persona is null or o.autore = p_persona)
        and (p_dal is null or (o.quando at time zone 'Europe/Rome')::date >= p_dal)
        and (p_al is null or (o.quando at time zone 'Europe/Rome')::date <= p_al)
      order by o.id desc limit least(greatest(p_quante, 1), 5000)
    ) x
  );
end $$;
grant execute on function public.registro_leggi(bigint, int, text, uuid, date, date, int) to authenticated;

-- Il regolamento, un testo per stagione. Sta solo qui: il codice dell'app è pubblico.
create table public.regolamenti (
  stagione int primary key references public.stagioni,
  testo text not null check (btrim(testo) <> '' and length(testo) <= 200000),
  -- Dove l'app segue una regola diversa da quella scritta.
  differenze text,
  aggiornato_il timestamptz not null default now()
);
comment on column public.regolamenti.testo is 'Righe semplici: "# " capitolo, "## " punto, "- " elenco, "| " riga di tabella';
alter table public.regolamenti enable row level security;
create policy lettura on public.regolamenti for select to authenticated using (accesso.attivo());
grant select on public.regolamenti to authenticated;
create trigger registra after insert or update or delete on public.regolamenti
  for each row execute function interno.registra();

create function public.regolamento_salva(p_stagione int, p_testo text, p_differenze text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform accesso.richiedi_admin();
  if coalesce(btrim(p_testo), '') = '' then
    raise exception 'Scrivi il testo del regolamento';
  elsif length(p_testo) > 200000 then
    raise exception 'Il testo è troppo lungo';
  elsif not exists (select from public.stagioni where anno = p_stagione and stato <> 'chiusa') then
    raise exception 'Il regolamento di una stagione chiusa non si cambia';
  end if;
  insert into public.regolamenti (stagione, testo, differenze) values (p_stagione, btrim(p_testo), nullif(btrim(p_differenze), ''))
  on conflict (stagione) do update set testo = excluded.testo, differenze = excluded.differenze, aggiornato_il = now();
end $$;
grant execute on function public.regolamento_salva(int, text, text) to authenticated;
