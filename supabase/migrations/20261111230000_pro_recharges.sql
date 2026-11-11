-- Michel Pro, étape 4 : recharges de messages (1000 messages, payés par la carte enregistrée de l'abonnement).
-- Rejouable sans risque.

insert into public.app_config (key, value) values
  -- Une recharge : nombre de messages et prix TTC en centimes (2,40 € = 2 € HT + 20 % de TVA).
  ('michel_pro_recharge', '{"messages": 1000, "prix_cents": 240}')
on conflict (key) do nothing;

create table if not exists public.pro_recharges (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.pro_clients (id) on delete cascade,
  -- paym_… (Stancer), noté dès que le paiement existe.
  paiement_id text unique,
  messages integer not null check (messages > 0),
  montant_cents integer not null check (montant_cents > 0),
  statut text not null default 'en_cours' check (statut in ('en_cours', 'paye', 'refuse')),
  numero_recu text,
  created_at timestamptz not null default now()
);
create index if not exists pro_recharges_client_idx on public.pro_recharges (client_id, created_at desc);
create index if not exists pro_recharges_attente_idx on public.pro_recharges (created_at) where statut = 'en_cours';

alter table public.pro_recharges enable row level security;
revoke all on public.pro_recharges from anon, authenticated;
grant select on public.pro_recharges to authenticated;
drop policy if exists pro_recharges_lecture on public.pro_recharges;
create policy pro_recharges_lecture on public.pro_recharges for select to authenticated
  using (exists (select 1 from public.pro_clients c where c.id = client_id and c.owner = (select auth.uid())));

-- La recharge est payée : elle passe « paye » (une seule fois) et les messages sont crédités, dans la
-- même transaction. Rejouable : une recharge déjà payée ne crédite jamais deux fois.
create or replace function public.pro_crediter_recharge(p_recharge bigint)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client uuid;
  v_messages integer;
begin
  update public.pro_recharges set statut = 'paye'
  where id = p_recharge and statut = 'en_cours'
  returning client_id, messages into v_client, v_messages;
  if not found then
    return false;
  end if;
  update public.pro_clients set recharge = recharge + v_messages where id = v_client;
  return true;
end;
$$;
revoke all on function public.pro_crediter_recharge(bigint) from public, anon, authenticated;
grant execute on function public.pro_crediter_recharge(bigint) to service_role;
