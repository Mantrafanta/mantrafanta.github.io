-- Il Triumvirato decide le dichiarazioni (attività 6.3). Approva e respingi valgono per ogni tipo di richiesta.

create function interno.dichiarazione_da_decidere(p_dichiarazione int, p_stato text) returns public.dichiarazioni
language plpgsql set search_path = '' as $$
declare d public.dichiarazioni;
begin
  perform accesso.richiedi_triumvirato();
  select * into d from public.dichiarazioni where id = p_dichiarazione and stato <> 'bozza' for update;
  if not found then
    raise exception 'Questa richiesta non c''è più: chi l''ha inviata l''ha ritirata';
  end if;
  if accesso.squadra() = d.squadra then
    raise exception 'È una richiesta della tua squadra: serve un altro membro del Triumvirato';
  end if;
  if d.stato <> p_stato then
    raise exception 'Questa richiesta è %: ricarica la pagina', d.stato;
  end if;
  return d;
end $$;

-- I crediti si muovono il giorno dell'asta: le conferme si pagano, il bonus della dirigenza entra.
create function interno.approva_estiva(d public.dichiarazioni) returns void
language plpgsql set search_path = '' as $$
begin
  perform interno.controlla_dichiarazione(d);
  if exists (
    (select giocatore, tesseramento, importo from public.dichiarazioni_giocatori where dichiarazione = d.id and come in ('contratto', 'conferma'))
    except
    (select giocatore, tesseramento, case when contratto_anni is null then conferma end from interno.candidati(d.squadra, d.stagione))
  ) or exists (
    (select giocatore from interno.candidati(d.squadra, d.stagione) where contratto_anni is not null)
    except
    (select giocatore from public.dichiarazioni_giocatori where dichiarazione = d.id and come = 'contratto')
  ) then
    raise exception 'Contratti o prezzi sono cambiati dopo l''invio: respingila, così la squadra la rimanda aggiornata';
  end if;
  insert into public.movimenti (stagione, squadra, data, causale, descrizione, importo, operazione, autore)
  select d.stagione, d.squadra, s.asta_il, x.causale, x.descrizione, x.importo, 'Dichiarazione ' || d.id, (select auth.uid())
  from public.stagioni s, (
    select 'conferma', 'Conferma di ' || g.nome, -y.importo
    from public.dichiarazioni_giocatori y join public.giocatori g on g.id = y.giocatore
    where y.dichiarazione = d.id and y.come = 'conferma'
    union all
    select 'dirigenza', format('Obiettivo dirigenza, %s° posto', d.obiettivo), interno.parametro(d.stagione, 'dirigenza_' || d.obiettivo)::int
    where d.obiettivo is not null
  ) x (causale, descrizione, importo)
  where s.anno = d.stagione and x.importo <> 0;
end $$;

create function public.dichiarazione_approva(p_dichiarazione int) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.dichiarazioni := interno.dichiarazione_da_decidere(p_dichiarazione, 'inviata');
begin
  lock table public.tesseramenti, public.prestiti, public.contratti in share row exclusive mode;
  perform set_config('interno.motivo', 'Dichiarazione ' || d.id, true);
  case d.tipo
    when 'estiva' then perform interno.approva_estiva(d);
  end case;
  update public.dichiarazioni set stato = 'approvata', decisa_da = (select auth.uid()), decisa_il = now() where id = d.id;
end $$;
grant execute on function public.dichiarazione_approva(int) to authenticated;

create function public.dichiarazione_respingi(p_dichiarazione int, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.dichiarazioni := interno.dichiarazione_da_decidere(p_dichiarazione, 'inviata');
  v_motivo text := nullif(btrim(p_motivo), '');
begin
  if v_motivo is null then
    raise exception 'Scrivi il motivo';
  end if;
  perform set_config('interno.motivo', v_motivo, true);
  update public.dichiarazioni set stato = 'respinta', motivo = v_motivo, decisa_da = (select auth.uid()), decisa_il = now()
    where id = d.id;
end $$;
grant execute on function public.dichiarazione_respingi(int, text) to authenticated;

-- Fino all'asta una dichiarazione approvata può tornare una bozza: i suoi crediti si annullano con movimenti contrari.
create function public.dichiarazione_riapri(p_dichiarazione int, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.dichiarazioni := interno.dichiarazione_da_decidere(p_dichiarazione, 'approvata');
  v_motivo text := nullif(btrim(p_motivo), '');
begin
  if v_motivo is null then
    raise exception 'Scrivi il motivo';
  end if;
  if d.tipo <> 'estiva' then
    raise exception 'Si riapre solo la dichiarazione estiva';
  end if;
  if (select asta_il from public.stagioni where anno = d.stagione) < (now() at time zone 'Europe/Rome')::date then
    raise exception 'L''asta è già passata: non si può più riaprire';
  end if;
  perform set_config('interno.motivo', v_motivo, true);
  perform interno.annulla_movimento(m.id, 'dichiarazione riaperta')
    from public.movimenti m
    where m.operazione = 'Dichiarazione ' || d.id and m.corregge is null
      and not exists (select from public.movimenti c where c.corregge = m.id);
  perform interno.torna_bozza(d.id);
  update public.dichiarazioni set motivo = v_motivo where id = d.id;
end $$;
grant execute on function public.dichiarazione_riapri(int, text) to authenticated;
