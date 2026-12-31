-- Una condizione risolta con dei crediti resta "da pagare" finché non passano su Leghe. Solo allora il Triumvirato
-- la segna come pagata e l'app scrive i due movimenti: così hanno la stessa data che hanno su Leghe.

alter table public.trattative_esiti
  add column pagato_il date,
  add column sostituito boolean not null default false,
  add constraint trattative_esiti_pagamento check (pagato_il is null or (importo is not null and not sostituito));
comment on column public.trattative_esiti.pagato_il is 'Il giorno in cui i crediti sono passati su Leghe; vuota se sono ancora da pagare';
comment on column public.trattative_esiti.sostituito is 'Corretto da un esito successivo prima del pagamento: i suoi crediti non si devono più';
-- Finora i movimenti nascevano insieme all'esito.
update public.trattative_esiti set pagato_il = (quando at time zone 'Europe/Rome')::date where importo is not null;

alter table public.trattative add column da_pagare boolean not null default false;
comment on column public.trattative.da_pagare is 'Una condizione risolta aspetta ancora il pagamento su Leghe';

create function interno.da_pagare(e public.trattative_esiti) returns boolean
language sql immutable set search_path = '' as $$ select e.importo is not null and e.pagato_il is null and not e.sostituito $$;
create function interno.aggiorna_da_pagare(p_trattativa int) returns void
language sql set search_path = '' as $$
  update public.trattative set da_pagare = exists (select from public.trattative_esiti e where e.trattativa = p_trattativa and interno.da_pagare(e))
  where id = p_trattativa
$$;

-- Con p_corregge l'esito prende il posto dell'ultimo, se non è ancora stato pagato; se lo è, si aggiunge.
drop function public.condizioni_esito(int, text, int, int, date);
create function public.condizioni_esito(
  p_trattativa int, p_testo text, p_paga int default null, p_importo int default null, p_ricontrolla_il date default null,
  p_corregge boolean default false
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trattative := interno.trattativa_da_decidere(p_trattativa, 'approvata');
begin
  if t.condizioni is null then
    raise exception 'Questa trattativa non ha condizioni';
  end if;
  if t.effetto_il > interno.oggi() then
    raise exception 'Questa trattativa non è ancora effettiva';
  end if;
  if coalesce(btrim(p_testo), '') = '' then
    raise exception 'Scrivi che cosa è successo';
  end if;
  if num_nonnulls(p_paga, p_importo) = 1 or p_importo <= 0 or p_paga not in (t.proponente, t.altra) then
    raise exception 'Indica quanti crediti si spostano e quale delle due squadre li paga';
  end if;
  if p_ricontrolla_il <= interno.oggi() then
    raise exception 'Il prossimo controllo deve essere nel futuro';
  end if;
  perform set_config('interno.motivo', 'Trattativa ' || t.id, true);
  if p_corregge then
    update public.trattative_esiti e set sostituito = true
    where e.id = (select max(id) from public.trattative_esiti where trattativa = t.id) and interno.da_pagare(e);
  end if;
  insert into public.trattative_esiti (trattativa, testo, paga, importo, ricontrolla_il, autore)
    values (t.id, btrim(p_testo), p_paga, p_importo, p_ricontrolla_il, (select auth.uid()));
  update public.trattative set condizioni_chiuse = p_ricontrolla_il is null,
    controllo_il = coalesce(p_ricontrolla_il, controllo_il) where id = t.id;
  perform interno.aggiorna_da_pagare(t.id);
end $$;
grant execute on function public.condizioni_esito(int, text, int, int, date, boolean) to authenticated;

create function public.condizioni_pagata(p_esito int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.trattative := interno.trattativa_da_decidere((select trattativa from public.trattative_esiti where id = p_esito), 'approvata');
  e public.trattative_esiti;
begin
  -- La trattativa è bloccata: nessun altro può pagare o correggere nello stesso momento.
  select * into e from public.trattative_esiti where id = p_esito;
  if not interno.da_pagare(e) then
    raise exception 'Questi crediti non sono da pagare: ricarica la pagina';
  end if;
  perform set_config('interno.motivo', 'Trattativa ' || t.id, true);
  update public.trattative_esiti set pagato_il = interno.oggi() where id = e.id;
  perform interno.movimenti_trattativa(t, case e.paga when t.altra then e.importo else -e.importo end, interno.oggi(), e.testo);
  perform interno.aggiorna_da_pagare(t.id);
end $$;
grant execute on function public.condizioni_pagata(int) to authenticated;

-- Registro: anche il pagamento è un'operazione.
create or replace function interno.operazioni() returns table (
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
  select r.id, r.quando, r.autore, 'trattative', 'Crediti di una condizione pagati', r.dopo->>'testo', null,
    format('%s ha pagato %s cr', interno.nome_squadra(r.dopo->>'paga'), r.dopo->>'importo'),
    null, array[t.proponente, t.altra], 'trattativa', t.id
  from r join public.trattative t on t.id = (r.dopo->>'trattativa')::int
  where r.tabella = 'trattative_esiti' and r.azione = 'update' and r.prima->>'pagato_il' is null and r.dopo->>'pagato_il' is not null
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

-- Avvisi: chi deve pagare o ricevere, e quanti pagamenti aspettano il Triumvirato.
create or replace function public.avvisi_leggi() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_mia int := accesso.squadra();
  v_triumvirato boolean := accesso.triumvirato();
  v_admin boolean := accesso.admin();
  v_oggi date := interno.oggi();
  v_estiva int := interno.dichiarazioni_aperte();
  v_contratti int := interno.contratti_aperti();
  v_clausole int := interno.clausole_aperte();
  v_fase record;
  v_esito jsonb;
begin
  if not accesso.attivo() then
    raise exception 'Serve un accesso attivo' using errcode = '42501';
  end if;
  select a.stagione, a.fase, e.nome, e.dal into v_fase from interno.fase_attuale() a
    cross join lateral (select * from interno.fasi_elenco(a.stagione) e where e.fase = a.fase) e;

  with x (genere, cosa, titolo, testo, entro, id) as (
    -- La propria squadra
    select 'fare', 'rosa', 'La tua rosa è fuori limite', f.problema, null::date, null::int
      from interno.fuori_limite() f where f.squadra = v_mia
    union all
    select 'fare', 'estiva', 'Dichiarazione estiva da inviare',
        case d.stato when 'respinta' then 'Il Triumvirato l''ha respinta: ' || d.motivo when 'bozza' then 'C''è una bozza non ancora inviata'
          else 'Contratti, conferme, U21 e obiettivo' end,
        (s.dichiarazioni_al at time zone 'Europe/Rome')::date, null
      from public.stagioni s
      left join public.dichiarazioni d on d.stagione = s.anno and d.squadra = v_mia and d.tipo = 'estiva' and d.stato <> 'annullata'
      where s.anno = v_estiva and v_mia is not null and coalesce(d.stato, '') not in ('inviata', 'approvata')
    union all
    select 'fare', 'clausole', 'Clausole rescissorie da scegliere', 'Valgono fino al 30 giugno', null, null
      where v_clausole is not null and v_mia is not null and not exists (select from public.dichiarazioni
        where tipo = 'clausole' and squadra = v_mia and stagione = v_clausole and stato in ('inviata', 'approvata'))
    union all
    select 'info', 'contratti', 'Puoi dichiarare contratti nuovi', 'Uno alla volta, con l''approvazione del Triumvirato', s.contratti_al, null
      from public.stagioni s where s.anno = v_contratti and v_mia is not null
    union all
    select 'info', 'richiesta', 'Contratto respinto', g.nome || ': ' || d.motivo, null, d.id
      from public.dichiarazioni d join public.dichiarazioni_giocatori y on y.dichiarazione = d.id join public.giocatori g on g.id = y.giocatore
      where d.tipo = 'contratto' and d.stato = 'respinta' and d.squadra = v_mia and (d.decisa_il at time zone 'Europe/Rome')::date > v_oggi - 7
    union all
    select 'info', 'trattativa', interno.riassunto_trattativa(t.id), 'Aspetta il Triumvirato', null, t.id
      from public.trattative t where t.stato = 'proposta' and v_mia in (t.proponente, t.altra)
    union all
    select 'info', 'trattativa', 'Condizioni di ' || interno.riassunto_trattativa(t.id), t.condizioni, t.controllo_il, t.id
      from public.trattative t where t.stato = 'approvata' and t.condizioni is not null and not t.condizioni_chiuse
        and t.controllo_il <= v_oggi + 30 and v_mia in (t.proponente, t.altra)
    union all
    select 'info', 'trattativa', case e.paga when v_mia then 'Devi pagare ' else 'Devi ricevere ' end || e.importo || ' cr',
        e.testo || ', ' || interno.riassunto_trattativa(t.id), null, t.id
      from public.trattative_esiti e join public.trattative t on t.id = e.trattativa
      where interno.da_pagare(e) and v_mia in (t.proponente, t.altra)
    union all
    select 'info', 'giocatore', 'Prestito di ' || g.nome, 'Torna da ' || a.nome || ' a ' || b.nome, p.al, g.id
      from public.prestiti p join public.tesseramenti t on t.id = p.tesseramento join public.giocatori g on g.id = t.giocatore
      join public.squadre a on a.id = p.squadra join public.squadre b on b.id = t.squadra
      where p.al between v_oggi and v_oggi + 30 and v_mia in (p.squadra, t.squadra)
    union all
    select 'info', 'giocatore', 'Contratto di ' || g.nome, 'Sta per scadere', c.al, g.id
      from public.contratti c join public.tesseramenti t on t.id = c.tesseramento join public.giocatori g on g.id = t.giocatore
      where c.al between v_oggi and v_oggi + 30 and t.al is null and t.squadra = v_mia
    union all
    select 'info', 'mercato', 'Il mercato sta per chiudere', m.nome, m.al, null
      from public.sessioni m where v_oggi between m.dal and m.al and m.al <= v_oggi + 7
    -- Il Triumvirato: ciò che riguarda la propria squadra lo decide un altro membro.
    union all
    select 'fare', 'approvazioni', case count(*) when 1 then '1 operazione da approvare' else count(*) || ' operazioni da approvare' end,
        'La più vecchia è del ' || to_char(min(q.quando) at time zone 'Europe/Rome', 'DD/MM/YYYY'), null, null
      from (
        select proposta_il as quando from public.trattative where stato = 'proposta' and v_mia is distinct from proponente and v_mia is distinct from altra
        union all
        select inviata_il from public.dichiarazioni where stato = 'inviata' and v_mia is distinct from squadra
      ) q where v_triumvirato having count(*) > 0
    union all
    select 'fare', 'condizioni', case n when 1 then 'Una trattativa con condizioni da controllare' else n || ' trattative con condizioni da controllare' end,
        'Scrivi che cosa è successo', null, null
      from (select interno.condizioni_scadute() as n) c where v_triumvirato and n > 0
    union all
    select 'info', 'condizioni', case count(*) when 1 then 'Un pagamento da registrare' else count(*) || ' pagamenti da registrare' end,
        'Quando i crediti sono passati su Leghe, segna la trattativa come pagata', null, null
      from public.trattative_esiti e join public.trattative t on t.id = e.trattativa
      where v_triumvirato and interno.da_pagare(e) and v_mia is distinct from t.proponente and v_mia is distinct from t.altra having count(*) > 0
    -- La fase, per chi ha voci da mettere a posto.
    union all
    select 'fare', 'stagione', 'Fase da chiudere: ' || v_fase.nome, 'Tutte le voci sono a posto', null, null
      where v_triumvirato and v_oggi >= v_fase.dal and not exists (select from interno.fase_voci(v_fase.stagione, v_fase.fase) v
        where not v.fatto and not exists (select from public.fasi_eccezioni e where e.stagione = v_fase.stagione and e.fase = v_fase.fase and e.voce = v.voce))
    union all
    select 'fare', 'stagione', v_fase.nome || case count(*) when 1 then ': manca una voce' else format(': mancano %s voci', count(*)) end,
        string_agg(v.titolo, ', '), null, null
      from interno.fase_voci(v_fase.stagione, v_fase.fase) v
      where v_oggi >= v_fase.dal and not v.fatto and (v.chi = 'admin' and v_admin or v.chi = 'triumvirato' and v_triumvirato)
        -- Queste due hanno già il loro avviso.
        and v.voce not in ('trattative', 'condizioni')
        and not exists (select from public.fasi_eccezioni e where e.stagione = v_fase.stagione and e.fase = v_fase.fase and e.voce = v.voce)
      having count(*) > 0
  )
  select coalesce(jsonb_agg(to_jsonb(x) order by genere, entro nulls last, titolo), '[]') into v_esito from x;
  return v_esito;
end $$;
