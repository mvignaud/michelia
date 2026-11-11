-- Michel Pro, étape 1 : le moteur d'abonnement sert désormais plusieurs produits.
-- Aucun changement pour MichelIA+ : toutes les lignes existantes prennent produit = 'michelia_plus'.
-- Un abonnement Michel Pro (produit = 'michel_pro') porte le client pro (pro_client_id) ; user_id reste
-- le propriétaire du client. Rejouable sans risque.

alter table public.abonnements add column if not exists produit text not null default 'michelia_plus'
  check (produit in ('michelia_plus', 'michel_pro'));
alter table public.abonnements add column if not exists pro_client_id uuid references public.pro_clients (id) on delete cascade;
-- Un abonnement Michel Pro a son client pro, un abonnement MichelIA+ n'en a jamais.
alter table public.abonnements drop constraint if exists abonnements_produit_client;
alter table public.abonnements add constraint abonnements_produit_client
  check ((produit = 'michel_pro') = (pro_client_id is not null));

-- Un seul abonnement vivant par compte ET par produit ; un seul par client pro.
drop index if exists public.abonnements_vivant_idx;
create unique index abonnements_vivant_idx on public.abonnements (user_id, produit)
  where statut in ('actif', 'impaye', 'resilie') or (statut = 'en_attente' and source = 'web');
create unique index if not exists abonnements_pro_vivant_idx on public.abonnements (pro_client_id)
  where pro_client_id is not null and (statut in ('actif', 'impaye', 'resilie') or (statut = 'en_attente' and source = 'web'));

-- MichelIA+ : ne lit que les abonnements MichelIA+.
create or replace function public.michelia_plus(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.abonnements
    where user_id = p_user
      and produit = 'michelia_plus'
      and statut in ('actif', 'impaye', 'resilie')
      and not essai
      and fin_periode > now()
  );
$$;
revoke all on function public.michelia_plus(uuid) from public, anon, authenticated;
grant execute on function public.michelia_plus(uuid) to service_role;

create or replace function public.mon_abonnement()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'actif', public.michelia_plus(a.user_id),
    'source', a.source,
    'formule', a.formule,
    'moyen', a.moyen,
    'statut', a.statut,
    'prix_cents', a.prix_cents,
    'fin_periode', a.fin_periode,
    'derniers_chiffres', a.derniers_chiffres,
    'remise_pct', case when a.prix_plein_cents is not null and a.prix_cents < a.prix_plein_cents then a.remise_pct end,
    'prix_plein_cents', case when a.prix_plein_cents is not null and a.prix_cents < a.prix_plein_cents then a.prix_plein_cents end,
    'remise_restante', case when a.prix_plein_cents is not null and a.prix_cents < a.prix_plein_cents and a.remise_periodes is not null
      then greatest(0, a.remise_periodes - (select count(*) from public.abonnement_echeances e where e.abonnement_id = a.id and e.statut = 'paye'))::integer end
  )
  from public.abonnements a
  where a.user_id = auth.uid()
    and a.produit = 'michelia_plus'
    and a.statut in ('actif', 'impaye', 'resilie')
  order by a.created_at desc
  limit 1;
$$;
revoke all on function public.mon_abonnement() from public, anon;
grant execute on function public.mon_abonnement() to authenticated;
