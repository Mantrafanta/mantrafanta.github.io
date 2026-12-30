-- Stagioni, parametri, squadre e nomi alternativi (attività 2.1).
-- Le tabelle restano chiuse: chi legge e chi modifica lo decide l'attività 2.2.

create extension if not exists unaccent with schema extensions;

-- ---------------------------------------------------------------- Stagioni

create table public.stagioni (
  anno int primary key check (anno between 2026 and 2100),
  nome text not null generated always as (anno || '/' || right((anno + 1)::text, 2)) stored,
  stato text not null default 'preparazione' check (stato in ('preparazione', 'in_corso', 'chiusa'))
);
comment on column public.stagioni.anno is 'Anno di inizio: 2026 per la stagione 2026/27';
create unique index stagioni_una_in_corso on public.stagioni (stato) where stato = 'in_corso';
alter table public.stagioni enable row level security;

-- --------------------------------------------------------------- Parametri

create table public.parametri_definizioni (
  chiave text primary key check (chiave ~ '^[a-z][a-z0-9_]*$'),
  argomento text not null check (
    argomento in ('rose', 'contratti', 'trattative', 'svincoli', 'nba', 'fpf', 'bonus', 'cassa')
  ),
  ordine int not null unique,
  nome text not null,
  unita text not null check (
    unita in ('crediti', 'centesimi', 'percento', 'giocatori', 'giorni', 'anni', 'giornate', 'slot', 'volte', 'punti')
  ),
  passo numeric not null default 1 check (passo > 0),
  minimo numeric not null,
  massimo numeric not null,
  regola text,
  check (minimo <= massimo)
);
comment on column public.parametri_definizioni.passo is 'Il valore deve essere un multiplo del passo';
comment on column public.parametri_definizioni.regola is 'Punto del regolamento';
comment on column public.parametri_definizioni.unita is 'Gli euro sono in centesimi';
alter table public.parametri_definizioni enable row level security;

create table public.parametri (
  stagione int not null references public.stagioni,
  chiave text not null references public.parametri_definizioni,
  valore numeric not null,
  primary key (stagione, chiave)
);
create index parametri_chiave on public.parametri (chiave);
alter table public.parametri enable row level security;

create function interno.parametro(p_stagione int, p_chiave text) returns numeric
language plpgsql stable set search_path = '' as $$
declare v numeric;
begin
  select valore into v from public.parametri where stagione = p_stagione and chiave = p_chiave;
  if v is null then
    raise exception 'Manca il parametro "%" della stagione %', p_chiave, p_stagione;
  end if;
  return v;
end $$;
comment on function interno.parametro is 'Da usare in tutti i calcoli: se il valore manca si ferma, non lo inventa';

create function interno.controlla_parametro() returns trigger
language plpgsql set search_path = '' as $$
declare
  d public.parametri_definizioni;
  v_stagione int := case when tg_op = 'DELETE' then old.stagione else new.stagione end;
begin
  if tg_op = 'UPDATE' and (new.stagione, new.chiave) is distinct from (old.stagione, old.chiave) then
    raise exception 'Di un parametro si può cambiare solo il valore';
  end if;
  if (select stato from public.stagioni where anno = v_stagione) = 'chiusa' then
    raise exception 'La stagione % è chiusa: i suoi parametri non si cambiano', v_stagione;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  select * into d from public.parametri_definizioni where chiave = new.chiave;
  if new.valore < d.minimo or new.valore > d.massimo then
    raise exception '"%" deve essere tra % e %', d.nome, d.minimo, d.massimo;
  end if;
  if new.valore % d.passo <> 0 then
    raise exception '"%" deve essere un multiplo di %', d.nome, d.passo;
  end if;
  return new;
end $$;
create trigger controlla before insert or update or delete on public.parametri
  for each row execute function interno.controlla_parametro();

-- I confronti tra parametri si fanno a fine transazione: così se ne possono cambiare due insieme.
create function interno.controlla_parametri_insieme() returns trigger
language plpgsql set search_path = '' as $$
declare
  c record;
  a public.parametri_definizioni;
  b public.parametri_definizioni;
begin
  for c in
    select x.meno, x.piu
    from (values
      ('rosa_min', 'rosa_max'),
      ('portieri_min', 'rosa_min'),
      ('triennali_max', 'slot_ordinari'),
      ('biennali_max', 'slot_ordinari'),
      ('fpf_soglia_minima', 'fpf_soglia_massima'),
      ('fattore_casa_min', 'fattore_casa_max'),
      ('svincolo_percento', 'svincolo_estero_percento')
    ) as x (meno, piu)
    join public.parametri m on m.stagione = new.stagione and m.chiave = x.meno
    join public.parametri p on p.stagione = new.stagione and p.chiave = x.piu
    where m.valore > p.valore and new.chiave in (x.meno, x.piu)
  loop
    select * into a from public.parametri_definizioni where chiave = c.meno;
    select * into b from public.parametri_definizioni where chiave = c.piu;
    raise exception '"%" non può superare "%"', a.nome, b.nome;
  end loop;
  return null;
end $$;
create constraint trigger controlla_insieme after insert or update on public.parametri
  deferrable initially deferred
  for each row execute function interno.controlla_parametri_insieme();

insert into public.parametri_definizioni
  (ordine, argomento, chiave, nome, unita, passo, minimo, massimo, regola) values
  (101, 'rose', 'rosa_min', 'Giocatori minimi', 'giocatori', 1, 11, 60, '7'),
  (102, 'rose', 'rosa_max', 'Giocatori massimi', 'giocatori', 1, 11, 60, '7'),
  (103, 'rose', 'portieri_min', 'Portieri minimi', 'giocatori', 1, 1, 10, '7'),
  (104, 'rose', 'u21_eta', 'Età da cui non si è più U21', 'anni', 1, 18, 25, '12.5'),
  (105, 'rose', 'fvm_percento', 'Parte del FVM/1000 che diventa FVM di Lega', 'percento', 1, 1, 100, null),
  (201, 'contratti', 'slot_ordinari', 'Slot ordinari', 'slot', 1, 0, 30, '12.1'),
  (202, 'contratti', 'slot_extra', 'Slot extra', 'slot', 1, 0, 30, '12.1'),
  (203, 'contratti', 'slot_u21_coppa', 'Slot U21 in più per chi vince la Coppa', 'slot', 1, 0, 5, '14.4'),
  (204, 'contratti', 'triennali_max', 'Contratti triennali massimi', 'giocatori', 1, 0, 30, '12.3'),
  (205, 'contratti', 'biennali_max', 'Contratti biennali massimi', 'giocatori', 1, 0, 30, '12.3'),
  (206, 'contratti', 'conferma_percento', 'Costo della conferma sul prezzo di riferimento', 'percento', 1, 0, 1000, '12.2'),
  (301, 'trattative', 'recompra_giorni_prima_asta', 'Recompra senza data: giorni prima dell''asta', 'giorni', 1, 0, 60, '13.5'),
  (302, 'trattative', 'recompra_giorni_risposta', 'Recompra: giorni per rispondere a un terzo', 'giorni', 1, 0, 30, '13.5'),
  (303, 'trattative', 'prestito_interrotto_percento', 'Rimborso del prestito interrotto', 'percento', 1, 0, 100, '13.5'),
  (401, 'svincoli', 'svincolo_percento', 'Recupero dello svincolo', 'percento', 1, 0, 100, '13.2'),
  (402, 'svincoli', 'svincolo_estero_percento', 'Recupero per trasferimento all''estero', 'percento', 1, 0, 100, '13.2'),
  (403, 'svincoli', 'clausole_per_squadra', 'Clausole rescissorie per squadra', 'giocatori', 1, 0, 20, '13.6'),
  (404, 'svincoli', 'clausola_percento', 'Importo della clausola sul FVM di Lega', 'percento', 1, 0, 1000, '13.6'),
  (501, 'nba', 'nba_obiettivo', 'Valore complessivo della Lega', 'crediti', 1, 0, 100000, '9.3'),
  (502, 'nba', 'nba_stacco', 'Stacco tra una posizione e la successiva', 'crediti', 1, 0, 1000, '9.3'),
  (601, 'fpf', 'fpf_soglia_minima', 'FPF sotto cui il fattore casa scende', 'crediti', 1, -1000, 1000, '16'),
  (602, 'fpf', 'fpf_soglia_massima', 'FPF da cui il fattore casa sale', 'crediti', 1, -1000, 1000, '16'),
  (603, 'fpf', 'fattore_casa_variazione', 'Variazione del fattore casa', 'punti', 0.5, 0, 5, '16'),
  (604, 'fpf', 'fattore_casa_min', 'Fattore casa minimo', 'punti', 0.5, -10, 10, '16'),
  (605, 'fpf', 'fattore_casa_max', 'Fattore casa massimo', 'punti', 0.5, -10, 10, '16'),
  (701, 'bonus', 'bonus_gol', 'Gol in campionato', 'crediti', 1, 0, 100, '14.1'),
  (702, 'bonus', 'giornate', 'Giornate del campionato della Lega', 'giornate', 1, 1, 38, '15.1'),
  (703, 'bonus', 'dirigenza_1', 'Obiettivo dirigenza: 1° posto', 'crediti', 1, 0, 1000, '14.2'),
  (704, 'bonus', 'dirigenza_2', 'Obiettivo dirigenza: 2° posto', 'crediti', 1, 0, 1000, '14.2'),
  (705, 'bonus', 'dirigenza_3', 'Obiettivo dirigenza: 3° posto', 'crediti', 1, 0, 1000, '14.2'),
  (706, 'bonus', 'dirigenza_4', 'Obiettivo dirigenza: 4° posto', 'crediti', 1, 0, 1000, '14.2'),
  (707, 'bonus', 'dirigenza_5', 'Obiettivo dirigenza: 5° posto', 'crediti', 1, 0, 1000, '14.2'),
  (708, 'bonus', 'dirigenza_malus_percento', 'Obiettivo mancato: parte del bonus da restituire', 'percento', 1, 0, 1000, '14.2'),
  (709, 'bonus', 'coppa_fase_finale', 'Fase finale della Coppa MantraFanta', 'crediti', 1, 0, 1000, '14.4'),
  (710, 'bonus', 'coppa_vittoria', 'Vittoria della Coppa MantraFanta', 'crediti', 1, 0, 1000, '14.4'),
  (711, 'bonus', 'ulmi_girone', 'Passaggio del girone ULMI', 'crediti', 1, 0, 1000, '14.4'),
  (712, 'bonus', 'ulmi_vittoria', 'Vittoria di una finale ULMI', 'crediti', 1, 0, 1000, '14.4'),
  (713, 'bonus', 'ulmi_formazione_multa', 'Multa per formazione ULMI non inserita', 'crediti', 1, 0, 1000, '17'),
  (714, 'bonus', 'uscita_gruppo_multa', 'Multa per la prima uscita dal gruppo WhatsApp', 'crediti', 1, 0, 1000, '17'),
  (715, 'bonus', 'gettone_costo', 'Costo di un gettone usato', 'crediti', 1, 0, 1000, '8.1'),
  (801, 'cassa', 'quota', 'Quota di iscrizione', 'centesimi', 1, 0, 100000, '18'),
  (802, 'cassa', 'costo_pareggio', 'Pareggio', 'centesimi', 1, 0, 10000, '18'),
  (803, 'cassa', 'costo_sconfitta', 'Sconfitta', 'centesimi', 1, 0, 10000, '18'),
  (804, 'cassa', 'costo_asta', 'Asta', 'centesimi', 1, 0, 100000, '18'),
  (805, 'cassa', 'costo_ulmi', 'ULMI', 'centesimi', 1, 0, 100000, null),
  (806, 'cassa', 'premio_1', 'Premio al 1° posto', 'centesimi', 1, 0, 1000000, '18'),
  (807, 'cassa', 'premio_2', 'Premio al 2° posto', 'centesimi', 1, 0, 1000000, '18'),
  (808, 'cassa', 'premio_3', 'Premio al 3° posto', 'centesimi', 1, 0, 1000000, '18');

insert into public.stagioni (anno, stato) values (2026, 'in_corso'), (2027, 'preparazione');

insert into public.parametri (stagione, chiave, valore)
select s.anno, v.chiave, v.valore
from public.stagioni s
cross join (values
  ('rosa_min', 23), ('rosa_max', 40), ('portieri_min', 2), ('u21_eta', 22), ('fvm_percento', 50),
  ('slot_ordinari', 8), ('slot_extra', 3), ('slot_u21_coppa', 1),
  ('triennali_max', 3), ('biennali_max', 5), ('conferma_percento', 200),
  ('recompra_giorni_prima_asta', 7), ('recompra_giorni_risposta', 3), ('prestito_interrotto_percento', 50),
  ('svincolo_percento', 50), ('svincolo_estero_percento', 100),
  ('clausole_per_squadra', 3), ('clausola_percento', 200),
  ('nba_obiettivo', 7000), ('nba_stacco', 20),
  ('fpf_soglia_minima', -50), ('fpf_soglia_massima', 50),
  ('fattore_casa_variazione', 0.5), ('fattore_casa_min', -0.5), ('fattore_casa_max', 2),
  ('bonus_gol', 1), ('giornate', 36),
  ('dirigenza_1', 80), ('dirigenza_2', 55), ('dirigenza_3', 35), ('dirigenza_4', 20), ('dirigenza_5', 10),
  ('dirigenza_malus_percento', 200),
  ('coppa_fase_finale', 5), ('coppa_vittoria', 10), ('ulmi_girone', 5), ('ulmi_vittoria', 10),
  ('ulmi_formazione_multa', 10), ('uscita_gruppo_multa', 5), ('gettone_costo', 5),
  ('quota', 4000), ('costo_pareggio', 50), ('costo_sconfitta', 100), ('costo_asta', 1000), ('costo_ulmi', 100),
  ('premio_1', 20000), ('premio_2', 12000), ('premio_3', 7000)
) as v (chiave, valore);

-- ----------------------------------------------------------------- Squadre

-- Stesso risultato per scritture diverse dello stesso nome: accenti, maiuscole,
-- apostrofi, punti e spazi non contano. Servirà anche per i nomi dei giocatori.
create function interno.normalizza(testo text) returns text
language sql immutable strict parallel safe set search_path = '' as $$
  select btrim(regexp_replace(
    regexp_replace(
      lower(extensions.unaccent('extensions.unaccent'::regdictionary, testo)),
      '[''’‘`´.]', '', 'g'),
    '[^a-z0-9]+', ' ', 'g'))
$$;

create table public.squadre (
  id int generated always as identity primary key,
  nome text not null check (nome = btrim(nome) and interno.normalizza(nome) <> '')
);
alter table public.squadre enable row level security;

create table public.squadre_nomi (
  id int generated always as identity primary key,
  squadra int not null references public.squadre,
  nome text not null,
  normalizzato text not null generated always as (interno.normalizza(nome)) stored,
  constraint squadre_nomi_normalizzato_key unique (normalizzato),
  check (interno.normalizza(nome) <> '')
);
comment on table public.squadre_nomi is
  'Tutti i nomi con cui una squadra compare nei file, compresi quello attuale e i precedenti';
create index squadre_nomi_squadra on public.squadre_nomi (squadra);
alter table public.squadre_nomi enable row level security;

-- Il nome attuale è sempre tra quelli riconosciuti; cambiandolo, il vecchio resta.
create function interno.registra_nome_squadra() returns trigger
language plpgsql set search_path = '' as $$
declare altra int;
begin
  insert into public.squadre_nomi (squadra, nome) values (new.id, new.nome)
    on conflict (normalizzato) do nothing;
  select squadra into altra from public.squadre_nomi where normalizzato = interno.normalizza(new.nome);
  if altra <> new.id then
    raise exception 'Il nome "%" è già di un''altra squadra', new.nome;
  end if;
  return null;
end $$;
create trigger registra_nome after insert or update of nome on public.squadre
  for each row execute function interno.registra_nome_squadra();

create function interno.trova_squadra(p_nome text) returns int
language sql stable set search_path = '' as $$
  select squadra from public.squadre_nomi where normalizzato = interno.normalizza(p_nome)
$$;
