-- Quanto costa confermare un giocatore e quanto si recupera svincolandolo (attività 3.5).
-- Regole 5.3 e 5.4 delle specifiche, con i parametri della stagione in corso. I mezzi crediti si arrotondano per eccesso.

create view public.costi with (security_invoker = true) as
select
  r.giocatore,
  case when r.contratto_al is null
    then ceil(r.prezzo * conferma.valore / 100)::int
  end as conferma,
  ceil((case when r.contratto_al is null then r.prezzo else r.fvm end) * svincolo.valore / 100)::int as svincolo
from public.rose r
join public.stagioni s on s.stato = 'in_corso'
join public.parametri conferma on conferma.stagione = s.anno and conferma.chiave = 'conferma_percento'
join public.parametri svincolo on svincolo.stagione = s.anno and svincolo.chiave = 'svincolo_percento';
comment on column public.costi.conferma is 'Vuoto se è sotto contratto: non serve confermarlo';
comment on column public.costi.svincolo is 'Vuoto se è sotto contratto e manca il FVM';

grant select on public.costi to authenticated;
