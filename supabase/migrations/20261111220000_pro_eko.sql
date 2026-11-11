-- Michel Pro, étape 3 : factures E-KO B2B et alertes limitées à MichelIA+.
-- Rien ne part dans E-KO tant que michel_pro_eko_actif ne vaut pas 'true' (Michel prélève alors lui-même).
-- Rejouable sans risque.

insert into public.app_config (key, value) values
  ('michel_pro_eko_actif', 'false'),
  -- Seuls les abonnements pris à partir de cette date partent dans E-KO.
  ('michel_pro_eko_depuis', '2999-01-01T00:00:00Z'),
  -- Code du plan créé dans E-KO (prix TTC 6,00 €, compte 706000, aucun e-mail au client).
  ('michel_pro_eko_plans', '{"mois": "PLAN-MICHELPRO-MOIS"}')
on conflict (key) do nothing;

-- Les alertes e-mail « abonnement, impayé, résiliation… » restent celles de MichelIA+.
drop trigger if exists alerte_abonnement on public.abonnements;
create trigger alerte_abonnement
  after insert or update of statut on public.abonnements
  for each row when (new.produit = 'michelia_plus')
  execute function public.alerte_abonnement();

-- Alerte de renouvellement : MichelIA+ seulement (même fonction que 20261107010000_codes_promo.sql, plus un garde).
create or replace function public.alerte_echeance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a public.abonnements%rowtype;
begin
  if new.essai or new.statut <> 'paye' or new.montant_cents = 0 or (tg_op = 'UPDATE' and old.statut = 'paye') then
    return new;
  end if;
  if not exists (
    select 1 from public.abonnement_echeances e
    where e.abonnement_id = new.abonnement_id and e.id < new.id and e.statut = 'paye'
  ) then
    return new;
  end if;
  select * into a from public.abonnements where id = new.abonnement_id;
  if a.produit <> 'michelia_plus' then
    return new;
  end if;
  perform public.deposer_alerte('renouvellement', jsonb_build_object(
    'id', a.id,
    'source', a.source,
    'formule', a.formule,
    'moyen', a.moyen,
    'montant_cents', new.montant_cents,
    'periode_fin', new.periode_fin,
    'prenom', (select first_name from public.profiles where id = a.user_id)
  ));
  return new;
exception when others then
  return new;
end;
$$;
