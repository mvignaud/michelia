-- Recherche sur internet pour Michel (10/11/2026) : compteurs et réglages.
-- À coller tel quel dans le SQL Editor de Supabase. Rejouable sans risque. Tout passe ou rien ne passe.
-- À coller AVANT de redéployer la fonction chat.

begin;

alter table public.usage_daily add column if not exists recherches integer not null default 0;
alter table public.usage_global add column if not exists recherches integer not null default 0;

-- Réglages (app_config) : la recherche est réservée aux inscrits ; 0 coupe la recherche pour un public.
insert into public.app_config (key, value) values
  ('recherche_active', 'true'),
  ('recherche_jour_member', '5'),
  ('recherche_jour_plus', '30'),
  ('recherche_jour_global', '500')
on conflict (key) do nothing;

-- Compte une recherche ou une lecture de page. Renvoie 'ok' ou 'limit' ; rien n'est compté si une limite est atteinte.
create or replace function public.consume_recherche(p_user uuid, p_day_limit integer, p_global_limit integer)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Europe/Paris')::date;
  counted integer;
begin
  insert into public.usage_global as g (day, recherches)
  values (today, 1)
  on conflict (day) do update
    set recherches = g.recherches + 1
    where g.recherches < p_global_limit
  returning recherches into counted;
  if counted is null then
    return 'limit';
  end if;

  insert into public.usage_daily as u (user_id, day, recherches)
  values (p_user, today, 1)
  on conflict (user_id, day) do update
    set recherches = u.recherches + 1
    where u.recherches < p_day_limit
  returning recherches into counted;
  if counted is null then
    update public.usage_global set recherches = recherches - 1 where day = today;
    return 'limit';
  end if;

  return 'ok';
end;
$$;
revoke all on function public.consume_recherche(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_recherche(uuid, integer, integer) to service_role;

commit;

select key, value from public.app_config where key like 'recherche%' order by 1;
