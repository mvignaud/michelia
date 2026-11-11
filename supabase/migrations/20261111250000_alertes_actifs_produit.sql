-- Alertes d'abonnement MichelIA+ : le compteur « abonnés actifs » ne compte plus les abonnements Michel Pro.
-- Seule la dernière ligne du jsonb change (and produit = 'michelia_plus'). Le déclencheur reste limité à MichelIA+.

create or replace function public.alerte_abonnement()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_avant text := case when tg_op = 'UPDATE' then old.statut end;
  v_genre text;
begin
  if new.essai or new.statut is not distinct from v_avant then
    return new;
  end if;
  v_genre := case
    when new.statut = 'actif' and v_avant = 'impaye' then 'reprise'
    when new.statut = 'actif' and v_avant = 'resilie' then 'reprise'
    when new.statut = 'actif' then 'abonnement'
    when new.statut = 'impaye' then 'impaye'
    when new.statut = 'resilie' then 'resiliation'
    -- Un premier paiement jamais passé n'était pas un abonnement : rien à dire.
    when new.statut = 'expire' and v_avant in ('actif', 'impaye', 'resilie') then 'fin_abonnement'
  end;
  if v_genre is null then
    return new;
  end if;
  perform public.deposer_alerte(v_genre, jsonb_build_object(
    'id', new.id,
    'source', new.source,
    'formule', new.formule,
    'moyen', new.moyen,
    'prix_cents', new.prix_cents,
    'fin_periode', new.fin_periode,
    'echecs', new.echecs,
    'email', new.email,
    'prenom', (select first_name from public.profiles where id = new.user_id),
    'actifs', (select count(*) from public.abonnements where statut in ('actif', 'impaye', 'resilie') and not essai and produit = 'michelia_plus')
  ));
  return new;
exception when others then
  return new;
end;
$$;
