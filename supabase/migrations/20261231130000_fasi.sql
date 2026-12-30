-- Fasi della stagione (attività 8.1, specifiche 7). Ogni fase è una lista di controllo: l'app guarda da sola che cosa è
-- fatto e il Triumvirato la chiude. Chiudendo l'ultima comincia la stagione nuova.

create table public.fasi (
  stagione int not null references public.stagioni,
  fase text not null check (fase in ('luglio', 'prima_asta', 'asta', 'dopo_asta', 'dicembre', 'gennaio', 'febbraio', 'giugno')),
  autore uuid references public.utenti,
  chiusa_il timestamptz not null default now(),
  primary key (stagione, fase)
);
comment on table public.fasi is 'Le fasi già chiuse. Quella attuale è la prima che manca nella stagione in corso';
comment on column public.fasi.autore is 'Vuoto per le fasi passate prima dell''app';
create index fasi_autore on public.fasi (autore);
alter table public.fasi enable row level security;

create table public.fasi_eccezioni (
  stagione int not null references public.stagioni,
  fase text not null,
  voce text not null,
  motivo text not null check (motivo = btrim(motivo) and motivo <> ''),
  autore uuid not null references public.utenti,
  quando timestamptz not null default now(),
  primary key (stagione, fase, voce)
);
comment on table public.fasi_eccezioni is 'Voci che il Triumvirato considera a posto anche se l''app non le vede fatte, con il perché';
create index fasi_eccezioni_autore on public.fasi_eccezioni (autore);
alter table public.fasi_eccezioni enable row level security;

create trigger registra after insert or update or delete on public.fasi
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.fasi_eccezioni
  for each row execute function interno.registra();
grant select on public.fasi, public.fasi_eccezioni to authenticated;
create policy lettura on public.fasi for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.fasi_eccezioni for select to authenticated using ((select accesso.attivo()));

-- L'app è nata a dicembre 2026: le fasi estive di quella stagione erano già passate.
insert into public.fasi (stagione, fase)
  select anno, f from public.stagioni, unnest(array['luglio', 'prima_asta', 'asta', 'dopo_asta']) f where anno = 2026;

create function interno.fasi_elenco(p_stagione int) returns table (ordine int, fase text, nome text, quando text, dal date)
language sql stable set search_path = '' as $$
  select x.ordine, x.fase, x.nome, x.quando, x.dal
  from (select asta_il from public.stagioni where anno = p_stagione) s
  cross join lateral (values
    (1, 'luglio', 'Apertura del mercato estivo', 'Dal 1° luglio', make_date(p_stagione, 7, 1)),
    (2, 'prima_asta', 'Prima dell''asta', 'Agosto', make_date(p_stagione, 8, 1)),
    (3, 'asta', 'Asta principale', 'Fine agosto', coalesce(s.asta_il, make_date(p_stagione, 8, 25))),
    (4, 'dopo_asta', 'Dopo l''asta e il mercato online', 'Settembre', coalesce(s.asta_il + 1, make_date(p_stagione, 9, 1))),
    (5, 'dicembre', 'Mercato invernale e gol', 'Dal 22 dicembre', make_date(p_stagione, 12, 22)),
    (6, 'gennaio', 'Scambi e pagamenti di gennaio', 'Dal 1° gennaio', make_date(p_stagione + 1, 1, 1)),
    (7, 'febbraio', 'Dopo il mercato di gennaio', 'Febbraio', make_date(p_stagione + 1, 2, 1)),
    (8, 'giugno', 'Fine stagione', 'Giugno', make_date(p_stagione + 1, 6, 1))
  ) x (ordine, fase, nome, quando, dal)
$$;
comment on function interno.fasi_elenco is 'Le otto fasi, in ordine; "dal" è il giorno da cui ha senso ricordarle';

create function interno.fase_attuale(out stagione int, out fase text)
language sql stable set search_path = '' as $$
  select s.anno, e.fase
  from public.stagioni s cross join lateral interno.fasi_elenco(s.anno) e
  where s.stato = 'in_corso' and not exists (select from public.fasi f where f.stagione = s.anno and f.fase = e.fase)
  order by e.ordine limit 1
$$;

-- Le squadre fuori dai limiti oggi. Sopra il massimo si svincola l'ultimo acquisto (regolamento 7, Decreto Duncan).
create function interno.fuori_limite() returns table (squadra int, nome text, problema text)
language sql stable set search_path = '' as $$
  with p as (
    select interno.parametro(anno, 'rosa_min')::int as minimo, interno.parametro(anno, 'rosa_max')::int as massimo,
      interno.parametro(anno, 'portieri_min')::int as portieri
    from public.stagioni where stato = 'in_corso'
  ),
  c as (
    select s.id, s.nome, count(r.giocatore)::int as giocatori, (count(*) filter (where r.reparto = 'P'))::int as portieri
    from public.squadre s left join public.rose r on r.squadra = s.id group by s.id, s.nome
  )
  select c.id, c.nome, concat_ws('. ',
    case when c.giocatori < p.minimo then format('%s giocatori, il minimo è %s', c.giocatori, p.minimo) end,
    case when c.giocatori > p.massimo then format('%s giocatori, il massimo è %s', c.giocatori, p.massimo)
      || coalesce('. L''ultimo acquisto è ' || (
        select g.nome from public.tesseramenti t join public.giocatori g on g.id = t.giocatore
        where t.squadra = c.id and t.al is null and t.dal <= interno.oggi() order by t.dal desc, t.id desc limit 1
      ) || ', da svincolare su Leghe', '') end,
    case when c.portieri < p.portieri then format('%s %s, il minimo è %s', c.portieri,
      case c.portieri when 1 then 'portiere' else 'portieri' end, p.portieri) end)
  from c, p
  where c.giocatori not between p.minimo and p.massimo or c.portieri < p.portieri
$$;

-- Chi era negli 8+3 approvati e dopo l'asta non è più in rosa, senza che una trattativa lo spieghi.
create function interno.usciti_dagli_slot(p_stagione int) returns table (squadra text, giocatore text)
language sql stable set search_path = '' as $$
  select s.nome, g.nome
  from public.dichiarazioni d
  join public.dichiarazioni_giocatori y on y.dichiarazione = d.id
  join public.tesseramenti t on t.id = y.tesseramento
  join public.giocatori g on g.id = y.giocatore
  join public.squadre s on s.id = d.squadra
  where d.tipo = 'estiva' and d.stato = 'approvata' and d.stagione = p_stagione
    and t.al >= (select asta_il from public.stagioni where anno = p_stagione) and t.al <= interno.oggi()
    and not exists (select from public.trattative x join public.trattative_giocatori z on z.trattativa = x.id
      where x.stato = 'approvata' and x.effetto_il = t.al and z.giocatore = t.giocatore and z.da = t.squadra)
$$;

create function interno.caricato(p_tipo text, p_dal date) returns date
language sql stable set search_path = '' as $$
  select max((creato_il at time zone 'Europe/Rome')::date) from public.caricamenti
  where tipo = p_tipo and annullato_il is null and (creato_il at time zone 'Europe/Rome')::date >= p_dal
$$;
comment on function interno.caricato is 'Il giorno dell''ultimo file valido di un tipo, se è stato caricato da quel giorno in poi';

-- Le voci di una fase. "chi" se ne occupa: admin, triumvirato o squadre. Senza le voci indispensabili la stagione nuova
-- partirebbe con numeri sbagliati: quelle non si possono segnare a posto a mano.
create function interno.fase_voci(p_stagione int, p_fase text) returns table (
  voce text, titolo text, chi text, fatto boolean, nota text, indispensabile boolean
)
language plpgsql stable set search_path = '' as $$
declare
  s public.stagioni;
  v_squadre int := (select count(*) from public.squadre);
  v_mancano text;
  v_n int;
  v_inverno date;
  v_aperto boolean;
begin
  select * into s from public.stagioni where anno = p_stagione;
  case p_fase
  when 'luglio' then
    return query values
      ('sessione_estiva', 'Sessione di mercato estiva', 'triumvirato',
        exists (select from public.sessioni where dal between make_date(p_stagione, 6, 15) and make_date(p_stagione, 9, 30)), null::text, false),
      ('asta_data', 'Data dell''asta principale', 'triumvirato', s.asta_il is not null, to_char(s.asta_il, 'DD/MM/YYYY'), false),
      ('dichiarazioni_termine', 'Termine per le dichiarazioni 8+3', 'triumvirato', s.dichiarazioni_al is not null,
        to_char(s.dichiarazioni_al at time zone 'Europe/Rome', 'DD/MM/YYYY HH24:MI'), false),
      ('coppa', 'Vincitrice dell''ultima Coppa', 'triumvirato', s.coppa is not null, (select nome from public.squadre where id = s.coppa), false);

  when 'prima_asta' then
    select count(*) filter (where d.id is null)::int, string_agg(q.nome, ', ' order by q.nome) filter (where d.id is null) into v_n, v_mancano
    from public.squadre q left join public.dichiarazioni d
      on d.squadra = q.id and d.stagione = p_stagione and d.tipo = 'estiva' and d.stato = 'approvata';
    return query values
      ('fvm_agosto', 'FVM di agosto, dalla lista calciatori', 'admin',
        exists (select from public.fotografie where momento = 'agosto' and extract(year from data) = p_stagione), null::text, false),
      ('dichiarazioni', 'Dichiarazioni 8+3 approvate', 'squadre', v_n = 0,
        format('%s squadre su %s', v_squadre - v_n, v_squadre) || coalesce('. Mancano: ' || v_mancano, ''), false);
    return query select * from interno.voce_trattative();

  when 'asta' then
    return query values
      ('asta', 'Asta principale', 'triumvirato', coalesce(s.asta_il <= interno.oggi(), false),
        coalesce(to_char(s.asta_il, 'DD/MM/YYYY'), 'Senza data'), false),
      ('lista_asta', 'Lista calciatori, dopo l''asta', 'admin', interno.caricato('lista', s.asta_il) is not null,
        to_char(interno.caricato('lista', s.asta_il), 'DD/MM/YYYY'), false),
      ('rose_asta', 'File delle rose, dopo l''asta', 'admin', interno.caricato('rose', s.asta_il) is not null,
        to_char(interno.caricato('rose', s.asta_il), 'DD/MM/YYYY'), false);
    return query select 'usciti'::text, 'Chi era negli 8+3 è ancora in rosa'::text, 'triumvirato'::text, count(*) = 0,
      string_agg(format('%s (%s)', u.giocatore, u.squadra), ', ' order by u.squadra, u.giocatore), false from interno.usciti_dagli_slot(p_stagione) u;
    return query select * from interno.voce_limiti();

  when 'dopo_asta' then
    select count(*)::int into v_n from public.dichiarazioni where tipo = 'contratto' and stagione = p_stagione and stato = 'inviata';
    return query values
      ('contratti_termine', 'Ultimo giorno per i contratti nuovi', 'triumvirato', s.contratti_al is not null, to_char(s.contratti_al, 'DD/MM/YYYY'), false),
      ('contratti', 'Contratti nuovi conclusi', 'triumvirato', coalesce(s.contratti_al < interno.oggi(), false) and v_n = 0,
        case when v_n > 0 then format('%s da approvare', v_n) when s.contratti_al >= interno.oggi() then 'Si possono ancora chiedere' end, false),
      ('fpf', 'FPF e fattore casa', 'triumvirato', exists (select from public.fpf where stagione = p_stagione), null, false);

  when 'dicembre' then
    return query values
      ('sessione_invernale', 'Sessione di mercato invernale', 'triumvirato',
        exists (select from public.sessioni where dal between make_date(p_stagione, 12, 1) and make_date(p_stagione + 1, 2, 28)), null::text, false),
      ('classifica_gennaio', 'File della classifica', 'admin',
        exists (select from public.classifiche where stagione = p_stagione and momento = 'gennaio')
          or exists (select from public.dati_leghe where stagione = p_stagione and momento = 'gennaio'), null, false),
      ('gol_gennaio', 'Gol della prima parte confermati', 'admin',
        exists (select from public.dati_leghe where stagione = p_stagione and momento = 'gennaio'), null, false);

  when 'gennaio' then
    return query select * from interno.voce_condizioni();
    return query values ('aste_paganti', 'Chi paga le aste di questa stagione', 'admin',
      exists (select from public.aste_paganti where stagione = p_stagione)
        or exists (select from public.dati_leghe where stagione = p_stagione - 1 and momento = 'giugno'), null::text, false);
    return query select * from interno.voce_trattative();

  when 'febbraio' then
    -- L'ultimo giorno di mercato invernale: i file valgono solo se caricati da lì in poi.
    select max(coalesce(al, 'infinity')) into v_inverno from public.sessioni
      where dal between make_date(p_stagione, 12, 1) and make_date(p_stagione + 1, 2, 28);
    v_aperto := coalesce(v_inverno >= interno.oggi(), false);
    v_inverno := coalesce(v_inverno, make_date(p_stagione + 1, 2, 1));
    select count(*) filter (where d.id is null)::int, string_agg(q.nome, ', ' order by q.nome) filter (where d.id is null) into v_n, v_mancano
    from public.squadre q left join public.dichiarazioni d
      on d.squadra = q.id and d.stagione = p_stagione and d.tipo = 'clausole' and d.stato = 'approvata';
    return query values
      ('mercato_chiuso', 'Mercato invernale chiuso', 'triumvirato', not v_aperto, null::text, false),
      ('lista_febbraio', 'Lista calciatori, dopo il mercato', 'admin', not v_aperto and interno.caricato('lista', v_inverno) is not null, null, false),
      ('rose_febbraio', 'File delle rose, dopo il mercato', 'admin', not v_aperto and interno.caricato('rose', v_inverno) is not null, null, false),
      ('crediti_gennaio', 'Crediti residui letti su Leghe', 'admin',
        exists (select from public.crediti_leghe where stagione = p_stagione and momento = 'gennaio'), 'Servono per l''FPF', false),
      ('clausole_data', 'Primo giorno per le clausole rescissorie', 'triumvirato', s.clausole_dal is not null, to_char(s.clausole_dal, 'DD/MM/YYYY'), false),
      ('clausole', 'Clausole rescissorie approvate', 'squadre', v_n = 0,
        format('%s squadre su %s', v_squadre - v_n, v_squadre) || coalesce('. Mancano: ' || v_mancano, ''), false);
    return query select * from interno.voce_limiti();

  when 'giugno' then
    select count(*)::int into v_n from public.dichiarazioni where stagione = p_stagione and stato = 'inviata';
    return query values
      ('coppe', 'Bonus di Coppa e ULMI', 'admin',
        exists (select from public.movimenti m where m.stagione = p_stagione and m.voce = 'coppa_vittoria' and m.corregge is null
          and not exists (select from public.movimenti c where c.corregge = m.id)), null::text, false),
      ('classifica_giugno', 'File della classifica finale', 'admin',
        exists (select from public.classifiche where stagione = p_stagione and momento = 'giugno')
          or exists (select from public.dati_leghe where stagione = p_stagione and momento = 'giugno'), null, false),
      ('dati_giugno', 'Dati di fine stagione confermati', 'admin',
        exists (select from public.dati_leghe where stagione = p_stagione and momento = 'giugno'), 'Posizioni, gol, gettoni e obiettivi', true),
      ('fvm_giugno', 'FVM di giugno, dalla lista calciatori', 'admin',
        exists (select from public.fotografie where momento = 'giugno' and extract(year from data) = p_stagione + 1), null, true);
    return query select * from interno.voce_condizioni();
    return query values
      ('crediti_giugno', 'Crediti residui letti su Leghe', 'admin',
        exists (select from public.crediti_leghe where stagione = p_stagione and momento = 'giugno'), 'Dopo aver riportato lì quelli di fine stagione', true),
      ('nba', 'NBA confermato', 'triumvirato', exists (select from public.nba where stagione = p_stagione), null::text, true),
      ('richieste', 'Nessuna richiesta delle squadre in sospeso', 'triumvirato', v_n = 0,
        case when v_n > 0 then format('%s da approvare o respingere', v_n) end, false),
      ('stagione_nuova', 'Parametri della stagione nuova', 'admin', exists (select from public.stagioni where anno = p_stagione + 1),
        'Da ricontrollare se il regolamento è cambiato', true);
  end case;
end $$;

-- Voci che tornano in più fasi.
create function interno.voce_trattative() returns table (voce text, titolo text, chi text, fatto boolean, nota text, indispensabile boolean)
language sql stable set search_path = '' as $$
  select 'trattative', 'Nessuna trattativa in attesa', 'triumvirato', count(*) = 0, case when count(*) > 0 then format('%s da approvare', count(*)) end, false
  from public.trattative where stato = 'proposta'
$$;
create function interno.voce_limiti() returns table (voce text, titolo text, chi text, fatto boolean, nota text, indispensabile boolean)
language sql stable set search_path = '' as $$
  select 'limiti', 'Rose nei limiti', 'squadre', count(*) = 0, string_agg(f.nome || ': ' || f.problema, '. ' order by f.nome), false
  from interno.fuori_limite() f
$$;
create function interno.condizioni_scadute() returns int
language sql stable set search_path = '' as $$
  select count(*)::int from public.trattative
  where stato = 'approvata' and condizioni is not null and not condizioni_chiuse and controllo_il <= interno.oggi()
$$;
create function interno.voce_condizioni() returns table (voce text, titolo text, chi text, fatto boolean, nota text, indispensabile boolean)
language sql stable set search_path = '' as $$
  select 'condizioni', 'Condizioni delle trattative controllate', 'triumvirato', n = 0, case when n > 0 then format('%s da controllare', n) end, false
  from (select interno.condizioni_scadute() as n) x
$$;

-- Che cosa succede chiudendo la fase: [{"titolo", "testo"}].
create function interno.fase_effetti(p_stagione int, p_fase text) returns jsonb
language sql stable set search_path = '' as $$
  with x (ordine, titolo, testo) as (
    select 1, 'Comincia la stagione ' || (p_stagione + 1) || '/' || right((p_stagione + 2)::text, 2),
      'I dati di quella che finisce restano da leggere e non si cambiano più'
      where p_fase = 'giugno'
    union all
    select 2, 'Prestiti che finiscono', string_agg(g.nome, ', ' order by g.nome)
      from public.prestiti p join public.tesseramenti t on t.id = p.tesseramento join public.giocatori g on g.id = t.giocatore
      where p_fase = 'giugno' and p.al = make_date(p_stagione + 1, 6, 30) having count(*) > 0
    union all
    select 3, 'Contratti che scadono', string_agg(g.nome, ', ' order by g.nome)
      from public.contratti c join public.tesseramenti t on t.id = c.tesseramento join public.giocatori g on g.id = t.giocatore
      where p_fase = 'giugno' and c.al = make_date(p_stagione + 1, 6, 30) and coalesce(t.al, 'infinity') > c.al having count(*) > 0
    union all
    select 4, 'Contratti che passano a 2 ANNI', string_agg(g.nome, ', ' order by g.nome)
      from public.contratti c join public.tesseramenti t on t.id = c.tesseramento join public.giocatori g on g.id = t.giocatore
      where p_fase = 'giugno' and c.al = make_date(p_stagione + 2, 6, 30) and t.al is null having count(*) > 0
    union all
    select 5, 'Clausole rescissorie', 'Decadono tutte' where p_fase = 'giugno'
    union all
    select 6, 'Trattative che valgono dall''asta', string_agg(g.nome, ', ' order by g.nome)
      from public.trattative t join public.trattative_giocatori y on y.trattativa = t.id join public.giocatori g on g.id = y.giocatore
      where p_fase = 'prima_asta' and t.stato = 'approvata' and t.effetto_il = (select asta_il from public.stagioni where anno = p_stagione)
      having count(*) > 0
  )
  select coalesce(jsonb_agg(jsonb_build_object('titolo', titolo, 'testo', testo) order by ordine), '[]') from x
$$;

-- {"stagione", "nome", "attuale", "fasi": [{"fase", "nome", "quando", "dal", "chiusa_il"}], "riapribile", "voci",
-- "effetti"}. La fase la vedono tutti; voci ed effetti solo Triumvirato e admin, perché dicono chi non ha ancora dichiarato.
create function public.stagione_leggi() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  v_gestisce boolean := accesso.triumvirato() or accesso.admin();
begin
  if not accesso.attivo() then
    raise exception 'Serve un accesso attivo' using errcode = '42501';
  end if;
  select * into a from interno.fase_attuale();
  return jsonb_build_object(
    'stagione', a.stagione,
    'nome', (select nome from public.stagioni where anno = a.stagione),
    'attuale', a.fase,
    'fasi', (select jsonb_agg(jsonb_build_object('fase', e.fase, 'nome', e.nome, 'quando', e.quando, 'dal', e.dal, 'chiusa_il', f.chiusa_il) order by e.ordine)
      from interno.fasi_elenco(a.stagione) e left join public.fasi f on f.stagione = a.stagione and f.fase = e.fase),
    'riapribile', exists (select from public.fasi where autore is not null),
    'voci', case when v_gestisce then (
      select jsonb_agg(to_jsonb(v) || jsonb_build_object('fatto', v.fatto or x.voce is not null, 'eccezione', x.motivo))
      from interno.fase_voci(a.stagione, a.fase) v
      left join public.fasi_eccezioni x on x.stagione = a.stagione and x.fase = a.fase and x.voce = v.voce) end,
    'effetti', case when v_gestisce then interno.fase_effetti(a.stagione, a.fase) end);
end $$;
grant execute on function public.stagione_leggi() to authenticated;

-- La fase che chi chiede ha davanti: se nel frattempo è cambiata, si ferma.
create function interno.richiedi_fase(p_stagione int, p_fase text) returns void
language plpgsql set search_path = '' as $$
begin
  perform accesso.richiedi_triumvirato();
  lock table public.fasi, public.stagioni in share row exclusive mode;
  if (select (a.stagione, a.fase) is distinct from (p_stagione, p_fase) from interno.fase_attuale() a) then
    raise exception 'La fase è cambiata: ricarica la pagina';
  end if;
end $$;

-- Senza motivo l'eccezione si toglie.
create function public.fase_eccezione(p_stagione int, p_fase text, p_voce text, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := nullif(btrim(p_motivo), '');
  v record;
begin
  perform interno.richiedi_fase(p_stagione, p_fase);
  if v_motivo is null then
    delete from public.fasi_eccezioni where stagione = p_stagione and fase = p_fase and voce = p_voce;
    return;
  end if;
  select * into v from interno.fase_voci(p_stagione, p_fase) x where x.voce = p_voce;
  if not found then
    raise exception 'Questa voce non c''è: ricarica la pagina';
  elsif v.indispensabile then
    raise exception '"%" serve davvero: senza non si può andare avanti', v.titolo;
  elsif v.fatto then
    raise exception '"%" è già a posto', v.titolo;
  end if;
  insert into public.fasi_eccezioni (stagione, fase, voce, motivo, autore) values (p_stagione, p_fase, p_voce, v_motivo, (select auth.uid()))
    on conflict (stagione, fase, voce) do update set motivo = excluded.motivo, autore = excluded.autore, quando = now();
end $$;
grant execute on function public.fase_eccezione(int, text, text, text) to authenticated;

create function public.fase_chiudi(p_stagione int, p_fase text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_aperte text;
begin
  perform interno.richiedi_fase(p_stagione, p_fase);
  select string_agg(v.titolo, ', ') into v_aperte from interno.fase_voci(p_stagione, p_fase) v
  where not v.fatto and not exists (select from public.fasi_eccezioni x where x.stagione = p_stagione and x.fase = p_fase and x.voce = v.voce);
  if v_aperte is not null then
    raise exception 'Mancano ancora: %', v_aperte;
  end if;
  if p_fase = 'giugno' and interno.oggi() < make_date(p_stagione + 1, 7, 1) then
    raise exception 'La stagione nuova comincia il 1° luglio: fino ad allora prestiti e contratti di questa valgono ancora';
  end if;
  insert into public.fasi (stagione, fase, autore) values (p_stagione, p_fase, (select auth.uid()));
  if p_fase = 'giugno' then
    update public.stagioni set stato = 'chiusa' where anno = p_stagione;
    update public.stagioni set stato = 'in_corso' where anno = p_stagione + 1;
  end if;
end $$;
grant execute on function public.fase_chiudi(int, text) to authenticated;

-- Riapre l'ultima fase chiusa. Se era la fine della stagione, si torna alla stagione di prima.
create function public.fase_riapri(p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare f public.fasi;
begin
  perform accesso.richiedi_triumvirato();
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'Scrivi il motivo';
  end if;
  lock table public.fasi, public.stagioni in share row exclusive mode;
  select x.* into f from public.fasi x join lateral interno.fasi_elenco(x.stagione) e on e.fase = x.fase
    order by x.stagione desc, e.ordine desc limit 1;
  if f.autore is null then
    raise exception 'Non c''è nessuna fase da riaprire';
  end if;
  if f.fase = 'giugno' and (
    exists (select from public.movimenti where creato_il > f.chiusa_il) or exists (select from public.cassa where creato_il > f.chiusa_il)
    or exists (select from public.caricamenti where creato_il > f.chiusa_il)
  ) then
    raise exception 'Nella stagione nuova ci sono già crediti, pagamenti o file: non si può più tornare indietro';
  end if;
  perform set_config('interno.motivo', btrim(p_motivo), true);
  delete from public.fasi where stagione = f.stagione and fase = f.fase;
  if f.fase = 'giugno' then
    update public.stagioni set stato = 'preparazione' where anno = f.stagione + 1;
    update public.stagioni set stato = 'in_corso' where anno = f.stagione;
  end if;
end $$;
grant execute on function public.fase_riapri(text) to authenticated;
