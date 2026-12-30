-- Giocatori, tesseramenti, prestiti, contratti e fotografie del FVM (attività 3.1).
-- Tutti gli utenti attivi leggono; le funzioni che scrivono arrivano con le prossime attività.

create extension if not exists btree_gist with schema extensions;

alter table public.stagioni add column asta_il date
  check (extract(year from asta_il) = anno);
comment on column public.stagioni.asta_il is 'Asta principale: è U21 chi quel giorno non ha ancora l''età del parametro u21_eta';

create table public.giocatori (
  id int primary key check (id > 0),
  nome text not null check (nome = btrim(nome) and nome <> ''),
  reparto text not null check (reparto in ('P', 'D', 'C', 'A')),
  ruoli text[] not null check (
    cardinality(ruoli) > 0
    and ruoli <@ array['POR', 'B', 'DD', 'DS', 'DC', 'E', 'M', 'C', 'W', 'T', 'A', 'PC']
  ),
  serie_a text check (serie_a = btrim(serie_a) and serie_a <> ''),
  nato_il date,
  check ((reparto = 'P') = ('POR' = any (ruoli)))
);
comment on column public.giocatori.id is 'Id di Fantacalcio: resta lo stesso anche se cambiano nome, squadra o ruolo';
comment on column public.giocatori.serie_a is 'Vuota se il giocatore non è nell''ultimo listone';
comment on column public.giocatori.nato_il is 'Vuota finché non arriva da un file';
alter table public.giocatori enable row level security;

-- ------------------------------------------------------------- Fotografie

-- Un listone di giugno o di agosto, con la sua data. Un valore salvato non cambia più.
create table public.fotografie (
  data date primary key,
  momento text not null check (momento in ('giugno', 'agosto'))
);
create unique index fotografie_una_per_momento on public.fotografie (momento, (extract(year from data)));
alter table public.fotografie enable row level security;

create table public.fvm (
  fotografia date not null references public.fotografie,
  giocatore int not null references public.giocatori,
  valore int not null check (valore >= 0),
  primary key (fotografia, giocatore)
);
comment on column public.fvm.valore is 'FVM di Lega, già ridotto secondo il parametro fvm_percento';
create index fvm_giocatore on public.fvm (giocatore);
alter table public.fvm enable row level security;

create function interno.fotografia_fissa() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Il FVM salvato è una fotografia: non si modifica';
end $$;
create trigger fissa before update on public.fotografie
  for each row execute function interno.fotografia_fissa();
create trigger fissa before update on public.fvm
  for each row execute function interno.fotografia_fissa();

-- ------------------------------------------------------------------- Rose

-- Di chi è un giocatore, da quando a quando. Un passaggio chiude una riga e ne apre un'altra.
create table public.tesseramenti (
  id int generated always as identity primary key,
  giocatore int not null references public.giocatori,
  squadra int not null references public.squadre,
  prezzo int not null check (prezzo >= 0),
  dal date,
  al date,
  check (dal <= al),
  -- Il giorno del passaggio appartiene già alla squadra nuova.
  constraint tesseramenti_un_proprietario exclude using gist (
    giocatore with operator(pg_catalog.=), daterange(dal, al) with operator(pg_catalog.&&)
  )
);
comment on column public.tesseramenti.dal is 'Vuota se era già in rosa quando sono stati caricati i dati iniziali';
comment on column public.tesseramenti.al is 'Vuota finché il giocatore è di questa squadra';
create index tesseramenti_squadra on public.tesseramenti (squadra);
alter table public.tesseramenti enable row level security;

create table public.prestiti (
  id int generated always as identity primary key,
  tesseramento int not null references public.tesseramenti,
  squadra int not null references public.squadre,
  dal date,
  al date not null,
  check (dal <= al),
  constraint prestiti_uno_alla_volta exclude using gist (
    tesseramento with operator(pg_catalog.=), daterange(dal, al, '[]') with operator(pg_catalog.&&)
  )
);
comment on column public.prestiti.squadra is 'La squadra che lo ha in rosa durante il prestito';
comment on column public.prestiti.dal is 'Vuota se il prestito era già iniziato quando sono stati caricati i dati iniziali';
comment on column public.prestiti.al is 'Ultimo giorno di prestito';
create index prestiti_squadra on public.prestiti (squadra);
alter table public.prestiti enable row level security;

create function interno.controlla_prestito() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.squadra = (select squadra from public.tesseramenti where id = new.tesseramento) then
    raise exception 'Una squadra non può avere in prestito un proprio giocatore';
  end if;
  return new;
end $$;
create trigger controlla before insert or update on public.prestiti
  for each row execute function interno.controlla_prestito();

-- Il contratto è legato al tesseramento: quando il giocatore cambia squadra decade da solo.
create table public.contratti (
  id int generated always as identity primary key,
  tesseramento int not null references public.tesseramenti,
  dal date,
  al date not null check (extract(month from al) = 6 and extract(day from al) = 30),
  check (dal <= al),
  constraint contratti_uno_alla_volta exclude using gist (
    tesseramento with operator(pg_catalog.=), daterange(dal, al, '[]') with operator(pg_catalog.&&)
  )
);
comment on column public.contratti.dal is 'Vuota se il contratto era già in corso quando sono stati caricati i dati iniziali';
comment on column public.contratti.al is 'Sempre un 30 giugno: da qui si contano le stagioni residue';
alter table public.contratti enable row level security;

-- --------------------------------------------------- Registro e permessi

create trigger registra after insert or update or delete on public.giocatori
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.fotografie
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.fvm
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.tesseramenti
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.prestiti
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.contratti
  for each row execute function interno.registra();

grant select on public.giocatori, public.fotografie, public.fvm,
  public.tesseramenti, public.prestiti, public.contratti to authenticated;

create policy lettura on public.giocatori for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.fotografie for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.fvm for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.tesseramenti for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.prestiti for select to authenticated using ((select accesso.attivo()));
create policy lettura on public.contratti for select to authenticated using ((select accesso.attivo()));
