-- Registro delle azioni (attività 2.5). Ogni modifica si annota da sola, con un trigger:
-- nessuna funzione può dimenticarsene. Le righe non si cambiano e non si cancellano.
-- La pagina per consultarlo arriva con la 8.5: fino ad allora la tabella resta chiusa,
-- perché ciò che non è ancora approvato non va mostrato a tutti.

create table interno.registro (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  autore uuid,
  tabella text not null,
  azione text not null check (azione in ('insert', 'update', 'delete')),
  prima jsonb,
  dopo jsonb,
  motivo text
);
comment on column interno.registro.quando is 'Inizio della transazione: le righe di una stessa operazione hanno lo stesso valore';
comment on column interno.registro.autore is 'L''utente che ha agito; vuoto se la modifica è stata fatta direttamente nel database';
create index registro_quando on interno.registro (quando);
create index registro_tabella on interno.registro (tabella, quando);
alter table interno.registro enable row level security;

create function interno.registro_intoccabile() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Il registro non si modifica: una correzione è una nuova operazione';
end $$;
create trigger intoccabile before update or delete on interno.registro
  for each row execute function interno.registro_intoccabile();
create trigger non_svuotabile before truncate on interno.registro
  for each statement execute function interno.registro_intoccabile();

-- Una funzione può indicare il motivo, o l'autore quando chi agisce non ha ancora un accesso:
-- perform set_config('interno.motivo', '...', true). Dalle API non si possono impostare.
create function interno.registra() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new is not distinct from old then
    return null;
  end if;
  insert into interno.registro (autore, tabella, azione, prima, dopo, motivo) values (
    coalesce(auth.uid(), nullif(current_setting('interno.autore', true), '')::uuid),
    tg_table_name,
    lower(tg_op),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    nullif(current_setting('interno.motivo', true), '')
  );
  return null;
end $$;

create trigger registra after insert or update or delete on public.stagioni
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.parametri
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.squadre
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.squadre_nomi
  for each row execute function interno.registra();
create trigger registra after insert or update or delete on public.utenti
  for each row execute function interno.registra();

-- Come prima, ma chi compare come autore del nuovo accesso è l'admin che ha invitato.
create or replace function public.invito_completa(p_invito bigint, p_utente uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare i interno.inviti;
begin
  select * into strict i from interno.inviti where id = p_invito and usato_il is not null for update;
  if i.utente is null then
    perform set_config('interno.autore', coalesce(i.creato_da::text, ''), true);
    insert into public.utenti (id, nome, squadra, triumvirato, admin)
    values (p_utente, i.nome, i.squadra, i.triumvirato, i.admin);
  elsif i.utente = p_utente then
    -- Password cambiata: gli altri dispositivi devono rifare l'accesso.
    delete from auth.sessions where user_id = p_utente;
  else
    raise exception 'L''invito è di un altro utente';
  end if;
end $$;
