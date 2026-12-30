-- Regole degli slot 8+3 e calendario dell'asta (attività 6.1, regolamento 12.1 e 14.4).

alter table public.stagioni
  add column dichiarazioni_al timestamptz,
  add column contratti_al date,
  add column coppa int references public.squadre,
  add constraint stagioni_calendario check (
    (dichiarazioni_al is null or asta_il is not null and (dichiarazioni_al at time zone 'Europe/Rome')::date <= asta_il)
    and (contratti_al is null or asta_il is not null and contratti_al >= asta_il)
  );
comment on column public.stagioni.dichiarazioni_al is 'Fino a quando si inviano le dichiarazioni 8+3; vuoto se non sono aperte';
comment on column public.stagioni.contratti_al is 'Ultimo giorno per dichiarare i contratti nuovi, dopo l''asta; vuoto se non si può';
comment on column public.stagioni.coppa is 'Chi ha vinto la Coppa della stagione prima: in questa ha uno slot U21 in più';
create index stagioni_coppa on public.stagioni (coppa);

-- p_dichiarazioni_al è un'ora italiana.
create function public.stagione_calendario(
  p_stagione int, p_asta_il date, p_dichiarazioni_al timestamp, p_contratti_al date, p_coppa int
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
    raise exception 'L''asta è già passata: si cambia solo l''ultimo giorno per i contratti';
  end if;
  if extract(year from p_asta_il) <> p_stagione then
    raise exception 'L''asta della stagione % è nel %', s.nome, p_stagione;
  end if;
  if p_asta_il is null and num_nonnulls(p_dichiarazioni_al, p_contratti_al) > 0 then
    raise exception 'Manca la data dell''asta';
  end if;
  if p_dichiarazioni_al::date > p_asta_il then
    raise exception 'Le dichiarazioni si chiudono entro il giorno dell''asta';
  end if;
  if p_contratti_al < p_asta_il then
    raise exception 'I contratti nuovi si dichiarano dopo l''asta';
  end if;
  update public.stagioni set asta_il = p_asta_il, dichiarazioni_al = p_dichiarazioni_al at time zone 'Europe/Rome',
    contratti_al = p_contratti_al, coppa = p_coppa where anno = p_stagione;
end $$;
grant execute on function public.stagione_calendario(int, date, timestamp, date, int) to authenticated;

-- Il primo limite superato, o vuoto se va tutto bene. I contratti stanno solo negli slot ordinari, le conferme solo in
-- quelli extra, acquisti estivi e U21 dove c'è posto. Lo slot della Coppa è solo per un U21.
create function interno.problema_slot(
  p_stagione int, p_squadra int, p_triennali int, p_biennali int, p_conferme int, p_estivi int, p_u21 int
) returns text
language plpgsql stable set search_path = '' as $$
declare
  v_ordinari int := interno.parametro(p_stagione, 'slot_ordinari');
  v_extra int := interno.parametro(p_stagione, 'slot_extra');
  v_triennali int := interno.parametro(p_stagione, 'triennali_max');
  v_biennali int := interno.parametro(p_stagione, 'biennali_max');
  v_coppa int := case when (select coppa from public.stagioni where anno = p_stagione) = p_squadra
    then interno.parametro(p_stagione, 'slot_u21_coppa') else 0 end;
begin
  if p_triennali > v_triennali then
    return format('%s contratti da 3 ANNI, il massimo è %s', p_triennali, v_triennali);
  elsif p_biennali > v_biennali then
    return format('%s contratti da 2 ANNI, il massimo è %s', p_biennali, v_biennali);
  elsif p_triennali + p_biennali > v_ordinari then
    return format('%s contratti, il massimo è %s', p_triennali + p_biennali, v_ordinari);
  elsif p_conferme > v_extra then
    return format('%s conferme, il massimo è %s', p_conferme, v_extra);
  elsif p_triennali + p_biennali + p_conferme + p_estivi + p_u21 - least(p_u21, v_coppa) > v_ordinari + v_extra then
    return format('%s giocatori, il massimo è %s', p_triennali + p_biennali + p_conferme + p_estivi + p_u21,
      v_ordinari + v_extra + least(p_u21, v_coppa));
  end if;
  return null;
end $$;
