-- La voix de Michel (07/11/2026) : lecture à voix haute des réponses avec ElevenLabs (fonction « voix »).
-- À coller tel quel dans le SQL Editor de Supabase. Rejouable sans risque. Tout passe ou rien ne passe.
-- Rien ne change pour les gens tant que voix_active reste à false.

begin;

-- 1. Réglages. voix_id (la voix ElevenLabs) se pose à part, une fois la voix choisie.
--    Quotas en caractères par jour (ce qu'ElevenLabs facture) : une réponse de Michel fait ~500 caractères.
insert into public.app_config (key, value) values
  ('voix_active', 'false'),
  ('voix_modele', 'eleven_multilingual_v2'),
  ('voix_max_chars', '1000'),
  ('voix_jour_membre', '1000'),
  ('voix_jour_plus', '5000'),
  ('voix_jour_global', '4000'),
  ('price_voix_kchar', '0.08')
on conflict (key) do nothing;

-- 2. Compteurs de caractères lus, par compte et pour tout le monde.
alter table public.usage_daily add column if not exists voix_chars bigint not null default 0;
alter table public.usage_global add column if not exists voix_chars bigint not null default 0;

-- Compte p_chars caractères de voix. Renvoie 'ok', 'user_limit' ou 'global_limit' ; rien n'est compté si
-- une limite est atteinte. Atomique : deux écoutes simultanées ne dépassent pas la limite.
create or replace function public.consume_voix(p_user uuid, p_chars integer, p_limit integer, p_global_limit integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Europe/Paris')::date;
  c integer := greatest(coalesce(p_chars, 0), 0);
  counted bigint;
begin
  if c > p_global_limit then
    return 'global_limit';
  end if;
  if c > p_limit then
    return 'user_limit';
  end if;

  insert into public.usage_global as g (day, voix_chars)
  values (today, c)
  on conflict (day) do update
    set voix_chars = g.voix_chars + c
    where g.voix_chars + c <= p_global_limit
  returning voix_chars into counted;
  if counted is null then
    return 'global_limit';
  end if;

  insert into public.usage_daily as u (user_id, day, voix_chars)
  values (p_user, today, c)
  on conflict (user_id, day) do update
    set voix_chars = u.voix_chars + c
    where u.voix_chars + c <= p_limit
  returning voix_chars into counted;
  if counted is null then
    update public.usage_global set voix_chars = voix_chars - c where day = today;
    return 'user_limit';
  end if;
  return 'ok';
end;
$$;
revoke all on function public.consume_voix(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_voix(uuid, integer, integer, integer) to service_role;

-- Rend les caractères d'une écoute qui n'a pas abouti (ElevenLabs en panne).
create or replace function public.rendre_voix(p_user uuid, p_chars integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Europe/Paris')::date;
  c integer := greatest(coalesce(p_chars, 0), 0);
begin
  update public.usage_global set voix_chars = greatest(voix_chars - c, 0) where day = today;
  update public.usage_daily set voix_chars = greatest(voix_chars - c, 0) where user_id = p_user and day = today;
end;
$$;
revoke all on function public.rendre_voix(uuid, integer) from public, anon, authenticated;
grant execute on function public.rendre_voix(uuid, integer) to service_role;

-- Le chat demande s'il faut montrer le bouton « Écouter » (rien d'autre n'est dévoilé).
create or replace function public.voix_ouverte()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select value from public.app_config where key = 'voix_active'), 'false') = 'true'
    and coalesce((select value from public.app_config where key = 'voix_id'), '') <> '';
$$;
revoke all on function public.voix_ouverte() from public;
grant execute on function public.voix_ouverte() to anon, authenticated, service_role;

-- 3. Coût indicatif de la voix (au prix ElevenLabs au caractère), ajouté au « Coût IA » du back-office
--    et du comptoir : chaque grok_cost(...) des 5 calculs de coût devient (grok_cost(...) + voix_cost(...)).
create or replace function public.voix_cost(p_chars bigint)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(p_chars, 0) * coalesce((select value::numeric from public.app_config where key = 'price_voix_kchar'), 0) / 1000;
$$;
revoke all on function public.voix_cost(bigint) from public, anon;
grant execute on function public.voix_cost(bigint) to authenticated, service_role;

do $$
declare
  f record;
  def text;
  neu text;
  avant int;
begin
  for f in
    select p.oid, p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public'
      and p.proname in ('admin_costs', 'admin_cout_par_actif', 'admin_user_usage', 'admin_users', 'comptoir_public')
  loop
    def := pg_get_functiondef(f.oid);
    continue when position('voix_cost(' in def) > 0;  -- déjà fait
    avant := (length(def) - length(replace(def, 'grok_cost(', ''))) / length('grok_cost(');
    if avant = 0 or position('grok_cache_tokens' in def) = 0 then
      raise exception 'Fonction % : le SQL « Grok moins cher » n''a pas été collé, rien n''a été modifié', f.proname;
    end if;
    neu := regexp_replace(
      def,
      'public\.grok_cost\(((\w+\.)?)grok_input_tokens, \1grok_output_tokens, \1grok_cache_tokens\)',
      '(public.grok_cost(\1grok_input_tokens, \1grok_output_tokens, \1grok_cache_tokens) + public.voix_cost(\1voix_chars))',
      'g'
    );
    if (length(neu) - length(replace(neu, 'voix_cost(', ''))) / length('voix_cost(') <> avant then
      raise exception 'Fonction % : appel de coût inattendu, rien n''a été modifié', f.proname;
    end if;
    execute neu;
  end loop;
end $$;

commit;

-- Vérification : 5 lignes, toutes à true.
select p.proname, pg_get_functiondef(p.oid) like '%voix_cost(%' as voix
from pg_proc p join pg_namespace s on s.oid = p.pronamespace
where s.nspname = 'public'
  and p.proname in ('admin_costs', 'admin_cout_par_actif', 'admin_user_usage', 'admin_users', 'comptoir_public');
