-- Bonus, multe e rettifiche (attività 7.1, regolamento 14.4 e 17). Le inserisce l'admin, con una motivazione.
-- Il saldo resta quello di Leghe: qui si annota che cosa va accreditato o tolto, e perché.

alter table public.movimenti add column voce text check (voce in (
  'coppa_fase_finale', 'coppa_vittoria', 'ulmi_girone', 'ulmi_vittoria', 'ulmi_formazione', 'uscita_gruppo', 'rettifica'
));
comment on column public.movimenti.voce is 'La voce del regolamento, per ciò che si inserisce in Bonus e rettifiche';

-- L'importo lo decide il regolamento; solo per la rettifica lo scrive l'admin.
create function public.bonus_inserisci(p_voce text, p_squadre int[], p_importo int, p_data date, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_oggi date := (now() at time zone 'Europe/Rome')::date;
  v_motivo text := nullif(btrim(p_motivo), '');
  s public.stagioni;
  v record;
  v_squadra int;
  v_importo int;
begin
  perform accesso.richiedi_admin();
  select * into v from (values
    ('coppa_fase_finale', 'coppa', 'Fase finale della Coppa MantraFanta', 'coppa_fase_finale', 1),
    ('coppa_vittoria', 'coppa', 'Vittoria della Coppa MantraFanta', 'coppa_vittoria', 1),
    ('ulmi_girone', 'ulmi', 'Passaggio del girone ULMI', 'ulmi_girone', 1),
    ('ulmi_vittoria', 'ulmi', 'Vittoria di una finale ULMI', 'ulmi_vittoria', 1),
    ('ulmi_formazione', 'multa', 'Formazione ULMI non inserita', 'ulmi_formazione_multa', -1),
    ('uscita_gruppo', 'multa', 'Uscita dal gruppo WhatsApp', 'uscita_gruppo_multa', -1),
    ('rettifica', 'rettifica', 'Rettifica', null, 1)
  ) x (voce, causale, nome, parametro, segno) where voce = p_voce;
  if not found then
    raise exception 'Scegli una voce';
  end if;
  if v_motivo is null then
    raise exception 'Scrivi il motivo';
  end if;
  if coalesce(cardinality(p_squadre), 0) = 0 then
    raise exception 'Scegli almeno una squadra';
  end if;
  if p_voce = 'coppa_vittoria' and cardinality(p_squadre) > 1 then
    raise exception 'La Coppa la vince una squadra sola';
  end if;
  if p_voce = 'rettifica' and coalesce(p_importo, 0) = 0 then
    raise exception 'Scrivi quanti crediti aggiungere o togliere';
  end if;
  select * into s from public.stagioni where stato = 'in_corso';
  if p_data is null or p_data > v_oggi or p_data < make_date(s.anno, 7, 1) then
    raise exception 'La data deve essere nella stagione % e non nel futuro', s.nome;
  end if;

  -- Una alla volta: per l'uscita dal gruppo conta quante ce ne sono già state.
  lock table public.movimenti in share row exclusive mode;
  foreach v_squadra in array p_squadre loop
    v_importo := case when p_voce = 'rettifica' then p_importo else v.segno * interno.parametro(s.anno, v.parametro) end;
    if p_voce = 'uscita_gruppo' then
      v_importo := v_importo * (2 ^ (select count(*) from public.movimenti m
        where m.squadra = v_squadra and m.stagione = s.anno and m.voce = 'uscita_gruppo' and m.corregge is null
          and not exists (select from public.movimenti c where c.corregge = m.id)))::int;
    end if;
    if v_importo = 0 then
      raise exception 'Per questa voce il regolamento di oggi prevede 0 crediti: controlla i Parametri';
    end if;
    insert into public.movimenti (stagione, squadra, data, causale, voce, descrizione, importo, autore)
      values (s.anno, v_squadra, p_data, v.causale, p_voce, v.nome || ': ' || v_motivo, v_importo, (select auth.uid()));
  end loop;
end $$;
grant execute on function public.bonus_inserisci(text, int[], int, date, text) to authenticated;

-- Chi inserisce corregge: prima toccava al Triumvirato. Ciò che nasce da un'altra operazione si corregge da lì.
create or replace function public.movimento_correggi(p_movimento bigint, p_motivo text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare m public.movimenti;
begin
  perform accesso.richiedi_admin();
  select * into m from public.movimenti where id = p_movimento;
  if m.causale = 'trattativa' then
    raise exception 'I crediti di una trattativa si correggono dalla trattativa';
  end if;
  if m.operazione is not null and m.corregge is null then
    raise exception 'Fa parte di un''altra operazione: si corregge da lì, oppure con una rettifica';
  end if;
  return interno.annulla_movimento(p_movimento, p_motivo);
end $$;
