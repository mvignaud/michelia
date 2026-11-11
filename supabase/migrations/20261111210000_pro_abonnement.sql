-- Michel Pro, étape 2 : l'abonnement par carte (moteur MichelIA+ généralisé).
-- Rien ne change pour les clients pro existants tant que pro_abonnement_requis vaut 'false'.
-- Rejouable sans risque.

insert into public.app_config (key, value) values
  -- Prix mensuel TTC en centimes : 6,00 € = 5 € HT + 20 % de TVA.
  ('michel_pro_prix', '{"mois": 600}'),
  -- 'true' : seul un abonnement Michel Pro actif donne droit aux messages inclus.
  ('pro_abonnement_requis', 'false'),
  -- 'true' : la souscription Michel Pro est ouverte à tous (sinon : essais Stancer de test et admins).
  ('pro_paiement_actif', 'false')
on conflict (key) do nothing;

-- Ce client pro a-t-il un abonnement en cours ? Résilié : oui jusqu'à la fin de la période payée.
create or replace function public.pro_abonnement_actif(p_client uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.abonnements
    where pro_client_id = p_client
      and produit = 'michel_pro'
      and statut in ('actif', 'impaye', 'resilie')
      and not essai
      and fin_periode > now()
  );
$$;
revoke all on function public.pro_abonnement_actif(uuid) from public, anon, authenticated;
grant execute on function public.pro_abonnement_actif(uuid) to service_role;

-- L'abonnement du client pro de la personne connectée, sans rien de sensible (ni jeton, ni e-mail).
create or replace function public.mon_abonnement_pro(p_client uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'actif', public.pro_abonnement_actif(a.pro_client_id),
    'statut', a.statut,
    'moyen', a.moyen,
    'prix_cents', a.prix_cents,
    'fin_periode', a.fin_periode,
    'derniers_chiffres', a.derniers_chiffres
  )
  from public.abonnements a
  where a.pro_client_id = p_client
    and a.produit = 'michel_pro'
    and a.statut in ('actif', 'impaye', 'resilie')
    and exists (select 1 from public.pro_clients c where c.id = p_client and c.owner = auth.uid())
  order by a.created_at desc
  limit 1;
$$;
revoke all on function public.mon_abonnement_pro(uuid) from public, anon;
grant execute on function public.mon_abonnement_pro(uuid) to authenticated;

-- Le chat : si l'abonnement est exigé, un client sans abonnement actif n'a plus de messages.
create or replace function public.pro_consommer(p_client uuid, p_visiteur text, p_max_heure integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.pro_clients%rowtype;
  mois_courant date := (date_trunc('month', now() at time zone 'Europe/Paris'))::date;
  h timestamptz := date_trunc('hour', now());
  vus integer;
begin
  select * into c from public.pro_clients where id = p_client for update;
  if not found or not c.actif then return 'quota'; end if;
  if coalesce((select value from public.app_config where key = 'pro_abonnement_requis'), 'false') = 'true'
     and not public.pro_abonnement_actif(p_client) then
    return 'quota';
  end if;
  if c.mois <> mois_courant then
    update public.pro_clients set mois = mois_courant, messages_mois = 0 where id = p_client;
    c.messages_mois := 0;
  end if;
  insert into public.pro_limites as l (client_id, visiteur, heure, n) values (p_client, p_visiteur, h, 1)
  on conflict (client_id, visiteur, heure) do update set n = l.n + 1
  returning n into vus;
  if vus > p_max_heure then return 'limite'; end if;
  if c.messages_mois >= c.quota_mois then
    if c.recharge <= 0 then return 'quota'; end if;
    update public.pro_clients set recharge = recharge - 1 where id = p_client;
  else
    update public.pro_clients set messages_mois = messages_mois + 1 where id = p_client;
  end if;
  delete from public.pro_limites where heure < now() - interval '2 hours';
  return 'ok';
end;
$$;
revoke all on function public.pro_consommer(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.pro_consommer(uuid, text, integer) to service_role;
