-- Coût de Sonnet pour MichelIA+ (08/11/2026) : les réponses du gros modèle sont comptées à part, à leur prix.
-- À coller tel quel dans le SQL Editor de Supabase. Rejouable sans risque. Tout passe ou rien ne passe.
-- À coller AVANT de redéployer la fonction chat (sinon l'enregistrement des jetons Sonnet échoue).
-- Demande préalable : les SQL « Grok », « Grok moins cher » et « Voix » doivent déjà avoir été collés.

begin;

-- 1. Jetons Sonnet comptés à part, par compte et par jour, et au total du jour.
alter table public.usage_daily
  add column if not exists sonnet_input_tokens bigint not null default 0,
  add column if not exists sonnet_output_tokens bigint not null default 0,
  add column if not exists sonnet_cache_read_tokens bigint not null default 0,
  add column if not exists sonnet_cache_write_tokens bigint not null default 0;
alter table public.usage_global
  add column if not exists sonnet_input_tokens bigint not null default 0,
  add column if not exists sonnet_output_tokens bigint not null default 0,
  add column if not exists sonnet_cache_read_tokens bigint not null default 0,
  add column if not exists sonnet_cache_write_tokens bigint not null default 0;

-- 2. Tarifs Sonnet 5.5 en dollars par million de jetons.
insert into public.app_config (key, value) values
  ('price_sonnet_input_mtok', '2.00'),
  ('price_sonnet_output_mtok', '10.00'),
  ('price_sonnet_cache_read_mtok', '0.20'),
  ('price_sonnet_cache_write_mtok', '2.50')
on conflict (key) do nothing;

-- 3. Coût en dollars d'un lot de jetons Sonnet.
create or replace function public.sonnet_cost(p_input bigint, p_output bigint, p_cache_read bigint, p_cache_write bigint)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select (
    coalesce(p_input, 0) * coalesce((select value::numeric from public.app_config where key = 'price_sonnet_input_mtok'), 0)
    + coalesce(p_output, 0) * coalesce((select value::numeric from public.app_config where key = 'price_sonnet_output_mtok'), 0)
    + coalesce(p_cache_read, 0) * coalesce((select value::numeric from public.app_config where key = 'price_sonnet_cache_read_mtok'), 0)
    + coalesce(p_cache_write, 0) * coalesce((select value::numeric from public.app_config where key = 'price_sonnet_cache_write_mtok'), 0)
  ) / 1000000;
$$;
revoke all on function public.sonnet_cost(bigint, bigint, bigint, bigint) from public, anon;
grant execute on function public.sonnet_cost(bigint, bigint, bigint, bigint) to authenticated, service_role;

-- 4. La fonction chat enregistre les jetons Sonnet de chaque réponse du gros modèle.
create or replace function public.record_sonnet_tokens(
  p_user uuid, p_input bigint, p_output bigint, p_cache_read bigint, p_cache_write bigint
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Europe/Paris')::date;
  i bigint := greatest(coalesce(p_input, 0), 0);
  o bigint := greatest(coalesce(p_output, 0), 0);
  r bigint := greatest(coalesce(p_cache_read, 0), 0);
  w bigint := greatest(coalesce(p_cache_write, 0), 0);
begin
  insert into public.usage_daily as u (user_id, day, sonnet_input_tokens, sonnet_output_tokens, sonnet_cache_read_tokens, sonnet_cache_write_tokens)
  values (p_user, today, i, o, r, w)
  on conflict (user_id, day) do update set
    sonnet_input_tokens = u.sonnet_input_tokens + i,
    sonnet_output_tokens = u.sonnet_output_tokens + o,
    sonnet_cache_read_tokens = u.sonnet_cache_read_tokens + r,
    sonnet_cache_write_tokens = u.sonnet_cache_write_tokens + w;
  insert into public.usage_global as g (day, sonnet_input_tokens, sonnet_output_tokens, sonnet_cache_read_tokens, sonnet_cache_write_tokens)
  values (today, i, o, r, w)
  on conflict (day) do update set
    sonnet_input_tokens = g.sonnet_input_tokens + i,
    sonnet_output_tokens = g.sonnet_output_tokens + o,
    sonnet_cache_read_tokens = g.sonnet_cache_read_tokens + r,
    sonnet_cache_write_tokens = g.sonnet_cache_write_tokens + w;
end;
$$;
revoke all on function public.record_sonnet_tokens(uuid, bigint, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.record_sonnet_tokens(uuid, bigint, bigint, bigint, bigint) to service_role;

-- 5. Les 5 calculs de coût du back-office (et du comptoir) ajoutent le coût Sonnet :
--    (grok_cost(...) + voix_cost(...)) devient (grok_cost(...) + voix_cost(...) + sonnet_cost(...)).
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
    continue when position('sonnet_cost(' in def) > 0;  -- déjà fait
    avant := (length(def) - length(replace(def, 'voix_cost(', ''))) / length('voix_cost(');
    if avant = 0 then
      raise exception 'Fonction % : le SQL « Voix » n''a pas été collé, rien n''a été modifié', f.proname;
    end if;
    neu := regexp_replace(
      def,
      'public\.voix_cost\(((\w+\.)?)voix_chars\)',
      'public.voix_cost(\1voix_chars) + public.sonnet_cost(\1sonnet_input_tokens, \1sonnet_output_tokens, \1sonnet_cache_read_tokens, \1sonnet_cache_write_tokens)',
      'g'
    );
    if (length(neu) - length(replace(neu, 'sonnet_cost(', ''))) / length('sonnet_cost(') <> avant then
      raise exception 'Fonction % : appel de coût inattendu, rien n''a été modifié', f.proname;
    end if;
    execute neu;
  end loop;
end $$;

commit;

-- Vérification : 5 lignes, toutes à true.
select p.proname, pg_get_functiondef(p.oid) like '%sonnet_cost(%' as sonnet
from pg_proc p join pg_namespace s on s.oid = p.pronamespace
where s.nspname = 'public'
  and p.proname in ('admin_costs', 'admin_cout_par_actif', 'admin_user_usage', 'admin_users', 'comptoir_public')
order by 1;
