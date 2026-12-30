-- Ogni squadra cambia solo il proprio stemma: nemmeno l'admin tocca quello degli altri.
create or replace function interno.richiedi_stemma(p_squadra int) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_squadra is null or accesso.squadra() is distinct from p_squadra then
    raise exception 'Questa operazione spetta al presidente della squadra' using errcode = '42501';
  end if;
end $$;
