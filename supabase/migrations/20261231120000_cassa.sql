-- Cassa in euro (attività 7.6, regolamento 18). L'app non fa pagamenti: l'admin scrive quelli già avvenuti.
-- Gli importi sono in centesimi e non si sommano mai ai crediti: stanno in tabelle diverse.

insert into public.parametri_definizioni (ordine, argomento, chiave, nome, unita, passo, minimo, massimo, regola)
  values (809, 'cassa', 'aste_quote', 'Aste pagate da ognuna delle squadre nella seconda metà della classifica', 'volte', 1, 0, 50, '18');
insert into public.parametri (stagione, chiave, valore) select anno, 'aste_quote', 4 from public.stagioni where stato <> 'chiusa';

create table public.cassa (
  id bigint generated always as identity primary key,
  stagione int not null references public.stagioni,
  squadra int not null references public.squadre,
  data date not null,
  tipo text not null check (tipo in ('versamento', 'rimborso', 'premio')),
  importo int not null check (importo <> 0),
  nota text check (nota = btrim(nota) and nota <> ''),
  corregge bigint unique references public.cassa,
  autore uuid not null references public.utenti,
  creato_il timestamptz not null default now(),
  check ((importo > 0) = ((tipo = 'versamento') = (corregge is null)))
);
comment on table public.cassa is 'I pagamenti avvenuti. Un errore si corregge con un pagamento contrario';
comment on column public.cassa.importo is 'Centesimi: positivo se entrano in cassa, negativo se escono';
create index cassa_squadra on public.cassa (squadra);
create index cassa_stagione on public.cassa (stagione);
create index cassa_autore on public.cassa (autore);
alter table public.cassa enable row level security;
create trigger intoccabile before update or delete on public.cassa
  for each row execute function interno.movimento_intoccabile();
create trigger non_svuotabile before truncate on public.cassa
  for each statement execute function interno.movimento_intoccabile();

-- Chi paga le aste lo dice la classifica finale della stagione prima. Qui si scrive solo se quella non è nell'app.
create table public.aste_paganti (
  stagione int not null references public.stagioni,
  squadra int not null references public.squadre,
  autore uuid not null references public.utenti,
  primary key (stagione, squadra)
);
create index aste_paganti_squadra on public.aste_paganti (squadra);
create index aste_paganti_autore on public.aste_paganti (autore);
alter table public.aste_paganti enable row level security;

create trigger registra after insert or update or delete on public.cassa
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.aste_paganti
  for each row execute function interno.registra();
grant select on public.cassa, public.aste_paganti to authenticated;
create policy lettura on public.cassa for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.aste_paganti for select to authenticated using ((select accesso.attivo()));

create view public.cassa_conti with (security_invoker = true) as
with s as (
  select anno,
    (select valore from public.parametri where stagione = anno and chiave = 'costo_ulmi')::int as ulmi,
    (select valore from public.parametri where stagione = anno and chiave = 'costo_asta')::int as asta,
    (select valore from public.parametri where stagione = anno and chiave = 'aste_quote')::int as aste,
    (select valore from public.parametri where stagione = anno and chiave = 'costo_pareggio')::int as pareggio,
    (select valore from public.parametri where stagione = anno and chiave = 'costo_sconfitta')::int as sconfitta
  from public.stagioni where stato <> 'preparazione'
),
finale as (
  select stagione, squadra, posizione, pareggiate, perse, count(*) over (partition by stagione) as squadre
  from public.dati_leghe where momento = 'giugno'
),
voci as (
  select s.anno as stagione, q.id as squadra, 'ulmi' as voce, 1 as quanti, -s.ulmi as importo from s cross join public.squadre q
  union all
  select s.anno, f.squadra, 'aste', s.aste, -s.aste * s.asta from s join finale f on f.stagione = s.anno - 1 and f.posizione * 2 > f.squadre
  union all
  select s.anno, a.squadra, 'aste', s.aste, -s.aste * s.asta from s join public.aste_paganti a on a.stagione = s.anno
  where not exists (select from finale f where f.stagione = s.anno - 1)
  union all
  select s.anno, f.squadra, 'pareggi', f.pareggiate, -f.pareggiate * s.pareggio from s join finale f on f.stagione = s.anno
  union all
  select s.anno, f.squadra, 'sconfitte', f.perse, -f.perse * s.sconfitta from s join finale f on f.stagione = s.anno
  union all
  select s.anno, f.squadra, 'premio', f.posizione, p.valore::int from s join finale f on f.stagione = s.anno
  join public.parametri p on p.stagione = s.anno and p.chiave = 'premio_' || f.posizione
)
select * from voci where importo <> 0;
comment on view public.cassa_conti is
  'Quanto spetta alla cassa (negativo) o alla squadra (positivo), in centesimi. Saldo = questi importi + i pagamenti';
comment on column public.cassa_conti.quanti is 'Quante volte; per il premio, la posizione';
grant select on public.cassa_conti to authenticated;

-- p_importo in centesimi, senza segno: entra per un versamento, esce per un rimborso o un premio.
create function public.cassa_registra(p_tipo text, p_squadre int[], p_importo int, p_data date, p_nota text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.stagioni;
begin
  perform accesso.richiedi_admin();
  if p_tipo is null or p_tipo not in ('versamento', 'rimborso', 'premio') then
    raise exception 'Scegli se è un versamento, un rimborso o un premio';
  end if;
  if coalesce(cardinality(p_squadre), 0) = 0 then
    raise exception 'Scegli almeno una squadra';
  end if;
  if p_importo is null or p_importo not between 1 and 1000000 then
    raise exception 'L''importo deve essere tra 0,01 e 10.000 euro';
  end if;
  select * into s from public.stagioni where stato = 'in_corso';
  if p_data is null or p_data > interno.oggi() or p_data < make_date(s.anno, 7, 1) then
    raise exception 'La data deve essere nella stagione % e non nel futuro', s.nome;
  end if;
  insert into public.cassa (stagione, squadra, data, tipo, importo, nota, autore)
    select distinct s.anno, x, p_data, p_tipo, case p_tipo when 'versamento' then p_importo else -p_importo end,
      nullif(btrim(p_nota), ''), (select auth.uid())
    from unnest(p_squadre) x;
end $$;
grant execute on function public.cassa_registra(text, int[], int, date, text) to authenticated;

create function public.cassa_correggi(p_pagamento bigint, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.cassa;
begin
  perform accesso.richiedi_admin();
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'Scrivi il motivo della correzione';
  end if;
  select * into c from public.cassa where id = p_pagamento;
  if not found or c.corregge is not null then
    raise exception 'Questo pagamento non si può correggere';
  end if;
  insert into public.cassa (stagione, squadra, data, tipo, importo, nota, corregge, autore)
    values (c.stagione, c.squadra, c.data, c.tipo, -c.importo, 'Correzione: ' || btrim(p_motivo), c.id, (select auth.uid()))
    on conflict (corregge) do nothing;
  if not found then
    raise exception 'Questo pagamento è già stato corretto';
  end if;
end $$;
grant execute on function public.cassa_correggi(bigint, text) to authenticated;

-- Sostituisce l'elenco di chi paga le aste nella stagione in corso.
create function public.aste_paganti_salva(p_squadre int[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_stagione int := (select anno from public.stagioni where stato = 'in_corso');
begin
  perform accesso.richiedi_admin();
  if exists (select from public.dati_leghe where stagione = v_stagione - 1 and momento = 'giugno') then
    raise exception 'Chi paga le aste lo decide già la classifica finale della stagione scorsa';
  end if;
  if cardinality(p_squadre) is distinct from (select count(*)::int / 2 from public.squadre) then
    raise exception 'Le aste le paga la seconda metà della classifica: scegli % squadre', (select count(*) / 2 from public.squadre);
  end if;
  delete from public.aste_paganti where stagione = v_stagione and squadra <> all (p_squadre);
  insert into public.aste_paganti (stagione, squadra, autore)
    select v_stagione, x, (select auth.uid()) from unnest(p_squadre) x on conflict do nothing;
end $$;
grant execute on function public.aste_paganti_salva(int[]) to authenticated;
