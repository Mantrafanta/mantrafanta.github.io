-- Modifica dei parametri, nuova stagione e nomi delle squadre (attività 2.6). Riservato all'admin.
-- I valori impossibili li rifiutano i controlli già presenti sulle tabelle.

create function public.parametri_modifica(p_stagione int, p_valori jsonb, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := coalesce(btrim(p_motivo), '');
  v_stato text;
  v record;
begin
  perform accesso.richiedi_admin();
  select stato into v_stato from public.stagioni where anno = p_stagione for share;
  if v_stato is null then
    raise exception 'Stagione inesistente';
  end if;
  if v_stato = 'in_corso' and v_motivo = '' then
    raise exception 'La stagione è iniziata: scrivi perché cambi il valore';
  end if;
  perform set_config('interno.motivo', v_motivo, true);
  for v in select key, value from jsonb_each_text(p_valori) loop
    if v.value is null then
      raise exception 'Manca un valore';
    end if;
    update public.parametri set valore = v.value::numeric where stagione = p_stagione and chiave = v.key;
    if not found then
      raise exception 'Parametro inesistente: %', v.key;
    end if;
  end loop;
  -- I confronti tra parametri si fanno adesso, dopo averli cambiati tutti.
  set constraints all immediate;
end $$;

-- Crea la stagione dopo l'ultima, con gli stessi valori.
create function public.stagione_prepara() returns int
language plpgsql security definer set search_path = '' as $$
declare v_ultima public.stagioni;
begin
  perform accesso.richiedi_admin();
  lock table public.stagioni in share row exclusive mode;
  select * into strict v_ultima from public.stagioni order by anno desc limit 1;
  if v_ultima.stato = 'preparazione' then
    raise exception 'La stagione % è già in preparazione', v_ultima.nome;
  end if;
  insert into public.stagioni (anno) values (v_ultima.anno + 1);
  insert into public.parametri (stagione, chiave, valore)
    select v_ultima.anno + 1, chiave, valore from public.parametri where stagione = v_ultima.anno;
  return v_ultima.anno + 1;
end $$;

create function public.squadra_rinomina(p_squadra int, p_nome text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform accesso.richiedi_admin();
  if interno.normalizza(coalesce(p_nome, '')) = '' then
    raise exception 'Scrivi il nome della squadra';
  end if;
  update public.squadre set nome = btrim(p_nome) where id = p_squadra;
  if not found then
    raise exception 'Squadra inesistente';
  end if;
end $$;

create function public.squadra_nome_aggiungi(p_squadra int, p_nome text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_altra text;
begin
  perform accesso.richiedi_admin();
  if interno.normalizza(coalesce(p_nome, '')) = '' then
    raise exception 'Scrivi il nome della squadra';
  end if;
  insert into public.squadre_nomi (squadra, nome) values (p_squadra, btrim(p_nome))
    on conflict (normalizzato) do nothing;
  if not found then
    select s.nome into v_altra from public.squadre s where s.id = interno.trova_squadra(p_nome);
    raise exception 'Questo nome è già riconosciuto come %', v_altra;
  end if;
end $$;

create function public.squadra_nome_togli(p_nome int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform accesso.richiedi_admin();
  if exists (select from public.squadre_nomi n join public.squadre s on s.id = n.squadra
      where n.id = p_nome and n.normalizzato = interno.normalizza(s.nome)) then
    raise exception 'È il nome attuale della squadra: non si può togliere';
  end if;
  delete from public.squadre_nomi where id = p_nome;
  if not found then
    raise exception 'Nome inesistente';
  end if;
end $$;

grant execute on function public.parametri_modifica(int, jsonb, text), public.stagione_prepara(),
  public.squadra_rinomina(int, text), public.squadra_nome_aggiungi(int, text), public.squadra_nome_togli(int)
  to authenticated;
