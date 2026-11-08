-- Limites de Sonnet pour MichelIA+ (08/11/2026) : 15 réponses par jour et par abonné, 5 par heure, 300 par jour au total.
-- Au-delà, Michel répond avec son modèle de tous les jours, sans message d'erreur.
-- À coller tel quel dans le SQL Editor de Supabase. Rejouable sans risque. Tout passe ou rien ne passe.
-- À coller AVANT de redéployer la fonction chat.

begin;

-- 1. Compteurs de réponses Sonnet : par compte et par jour, par compte et par heure, et au total du jour.
alter table public.usage_daily add column if not exists sonnet_messages integer not null default 0;
alter table public.usage_hourly add column if not exists sonnet_messages integer not null default 0;
alter table public.usage_global add column if not exists sonnet_messages integer not null default 0;

-- 2. Réglages (modifiables dans app_config sans redéployer).
insert into public.app_config (key, value) values
  ('sonnet_jour_plus', '15'),
  ('sonnet_heure_plus', '5'),
  ('sonnet_jour_global', '300')
on conflict (key) do nothing;

-- 3. Compte une réponse Sonnet. Renvoie 'ok' ou 'limit' ; rien n'est compté si une limite est atteinte.
create or replace function public.consume_sonnet(
  p_user uuid,
  p_day_limit integer,
  p_hour_limit integer,
  p_global_limit integer
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Europe/Paris')::date;
  this_hour timestamptz := date_trunc('hour', now());
  counted integer;
begin
  insert into public.usage_global as g (day, sonnet_messages)
  values (today, 1)
  on conflict (day) do update
    set sonnet_messages = g.sonnet_messages + 1
    where g.sonnet_messages < p_global_limit
  returning sonnet_messages into counted;
  if counted is null then
    return 'limit';
  end if;

  insert into public.usage_hourly as h (user_id, hour, sonnet_messages)
  values (p_user, this_hour, 1)
  on conflict (user_id, hour) do update
    set sonnet_messages = h.sonnet_messages + 1
    where h.sonnet_messages < p_hour_limit
  returning sonnet_messages into counted;
  if counted is null then
    update public.usage_global set sonnet_messages = sonnet_messages - 1 where day = today;
    return 'limit';
  end if;

  insert into public.usage_daily as u (user_id, day, sonnet_messages)
  values (p_user, today, 1)
  on conflict (user_id, day) do update
    set sonnet_messages = u.sonnet_messages + 1
    where u.sonnet_messages < p_day_limit
  returning sonnet_messages into counted;
  if counted is null then
    update public.usage_global set sonnet_messages = sonnet_messages - 1 where day = today;
    update public.usage_hourly set sonnet_messages = sonnet_messages - 1 where user_id = p_user and hour = this_hour;
    return 'limit';
  end if;

  return 'ok';
end;
$$;
revoke all on function public.consume_sonnet(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_sonnet(uuid, integer, integer, integer) to service_role;

commit;

-- Vérification : 3 lignes
select key, value from public.app_config where key in ('sonnet_jour_plus', 'sonnet_heure_plus', 'sonnet_jour_global') order by 1;
