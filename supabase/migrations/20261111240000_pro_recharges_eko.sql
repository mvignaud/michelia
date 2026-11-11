-- Michel Pro, étape 5 : chaque recharge payée est facturée dans E-KO (quand michel_pro_eko_actif vaut 'true').
-- Rejouable sans risque.

alter table public.pro_recharges add column if not exists eko_facture text;
alter table public.pro_recharges add column if not exists eko_regle_le timestamptz;
alter table public.pro_recharges add column if not exists eko_erreur text;
alter table public.pro_recharges add column if not exists eko_tentatives integer not null default 0;
create index if not exists pro_recharges_a_facturer_idx on public.pro_recharges (id)
  where statut = 'paye' and eko_regle_le is null and eko_erreur is null;
