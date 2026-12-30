-- Avvisi (attività 8.2, specifiche 4.9). Non si salvano: si ricavano ogni volta dai dati, quindi una cosa da fare
-- sparisce quando è fatta e non quando viene letta.

-- Per esempio "Verdi ⇄ Neri + 10 cr" o "Marroni per 14 cr", come riassunto() nell'app.
create function interno.riassunto_trattativa(p_trattativa int) returns text
language sql stable set search_path = '' as $$
  select case
    when a.testo is null and b.testo is null then 'Ancora vuota'
    when a.testo is null or b.testo is null then coalesce(a.testo, b.testo) || ' in cambio di niente'
    when a.nomi is null then b.testo || ' per ' || a.testo
    when b.nomi is null then a.testo || ' per ' || b.testo
    else a.testo || ' ⇄ ' || b.testo end
  from public.trattative t
  cross join lateral (
    select n.nomi, nullif(concat_ws(' + ', n.nomi, case when t.crediti_proponente > 0 then t.crediti_proponente || ' cr' end), '') as testo
    from (select string_agg(g.nome || case when y.prestito_al is not null then ' in prestito' else '' end, ' + ' order by g.nome) as nomi
      from public.trattative_giocatori y join public.giocatori g on g.id = y.giocatore where y.trattativa = t.id and y.da = t.proponente) n
  ) a
  cross join lateral (
    select n.nomi, nullif(concat_ws(' + ', n.nomi, case when t.crediti_altra > 0 then t.crediti_altra || ' cr' end), '') as testo
    from (select string_agg(g.nome || case when y.prestito_al is not null then ' in prestito' else '' end, ' + ' order by g.nome) as nomi
      from public.trattative_giocatori y join public.giocatori g on g.id = y.giocatore where y.trattativa = t.id and y.da = t.altra) n
  ) b
  where t.id = p_trattativa
$$;

-- Gli avvisi di chi chiede, dal più urgente: [{"genere": "fare" | "info", "cosa", "titolo", "testo", "entro", "id"}].
-- "cosa" dice all'app dove si risolve; "id" è la trattativa o la richiesta, se serve.
create function public.avvisi_leggi() returns jsonb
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
grant execute on function public.avvisi_leggi() to authenticated;
